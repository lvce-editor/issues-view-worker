import type { Repository } from '../GitHubUrl/GitHubUrl.ts'

export interface GitHubUser {
  readonly avatarUrl: string
  readonly login: string
}

export interface GitHubLabel {
  readonly color: string
  readonly name: string
}

type GitHubIssueState = 'closed' | 'open'
type GitHubStateReason = 'completed' | 'duplicate' | 'not_planned' | ''

export interface GitHubIssue {
  readonly assignees: readonly GitHubUser[]
  readonly author: GitHubUser | undefined
  readonly body: string
  readonly closedAt: string
  readonly comments: number
  readonly createdAt: string
  readonly htmlUrl: string
  readonly labels: readonly GitHubLabel[]
  readonly milestone: string
  readonly number: number
  readonly state: GitHubIssueState
  readonly stateReason: GitHubStateReason
  readonly title: string
  readonly updatedAt: string
}

export type GitHubErrorKind = 'http' | 'invalid-response' | 'network' | 'not-found' | 'rate-limited'

export class GitHubError extends Error {
  readonly kind: GitHubErrorKind
  readonly resetAt: number | undefined

  constructor(kind: GitHubErrorKind, message: string, resetAt?: number) {
    super(message)
    this.name = 'GitHubError'
    this.kind = kind
    this.resetAt = resetAt
  }
}

export interface GitHubClient {
  readonly loadIssues: (repository: Repository, signal?: Readonly<AbortSignal>) => Promise<readonly GitHubIssue[]>
}

type Fetch = (url: string, signal?: Readonly<AbortSignal>) => Promise<Response>

const apiUrl = 'https://api.github.com'
const pageSize = 100
const maxOpenPages = 3
const closedLimit = 30
const avatarHosts = new Set(['avatars.githubusercontent.com'])
const hexColorRegex = /^[\da-f]{6}$/i
const stateReasons: readonly GitHubStateReason[] = ['completed', 'duplicate', 'not_planned']

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

const getString = (value: unknown): string => (typeof value === 'string' ? value : '')

const getAvatarUrl = (value: unknown): string => {
  const url = getString(value)
  if (!URL.canParse(url)) return ''
  const parsed = new URL(url)
  if (parsed.protocol !== 'https:' || !avatarHosts.has(parsed.hostname)) return ''
  parsed.searchParams.set('s', '40')
  return parsed.href
}

const toUser = (value: unknown): GitHubUser | undefined => {
  if (!isRecord(value)) return undefined
  const login = getString(value.login)
  if (!login) return undefined
  return { avatarUrl: getAvatarUrl(value.avatar_url), login }
}

const toLabel = (value: unknown): GitHubLabel | undefined => {
  if (typeof value === 'string') return value ? { color: '', name: value } : undefined
  if (!isRecord(value)) return undefined
  const name = getString(value.name)
  if (!name) return undefined
  const color = getString(value.color)
  return { color: hexColorRegex.test(color) ? color.toLowerCase() : '', name }
}

const toStateReason = (value: unknown): GitHubStateReason => {
  return stateReasons.find((reason) => reason === value) ?? ''
}

const getHtmlUrl = (value: unknown): string => {
  const url = getString(value)
  return url.startsWith('https://github.com/') ? url : ''
}

export const toIssue = (value: unknown): GitHubIssue | undefined => {
  if (!isRecord(value) || 'pull_request' in value) return undefined
  const { number } = value
  if (typeof number !== 'number' || !Number.isSafeInteger(number)) return undefined
  const title = getString(value.title)
  if (!title) return undefined
  const assignees = Array.isArray(value.assignees) ? value.assignees.map(toUser).filter((user) => user !== undefined) : []
  const labels = Array.isArray(value.labels) ? value.labels.map(toLabel).filter((label) => label !== undefined) : []
  return {
    assignees,
    author: toUser(value.user),
    body: getString(value.body),
    closedAt: getString(value.closed_at),
    comments: typeof value.comments === 'number' ? value.comments : 0,
    createdAt: getString(value.created_at),
    htmlUrl: getHtmlUrl(value.html_url),
    labels,
    milestone: isRecord(value.milestone) ? getString(value.milestone.title) : '',
    number,
    state: value.state === 'closed' ? 'closed' : 'open',
    stateReason: toStateReason(value.state_reason),
    title,
    updatedAt: getString(value.updated_at),
  }
}

const getResetAt = (response: Response): number | undefined => {
  const reset = Number(response.headers.get('x-ratelimit-reset'))
  return Number.isFinite(reset) && reset > 0 ? reset * 1000 : undefined
}

const toResponseError = (response: Response, repository: Repository): GitHubError => {
  const name = `${repository.owner}/${repository.repo}`
  if (response.status === 404 || response.status === 410)
    return new GitHubError('not-found', `Repository ${name} was not found or its issues are not public.`)
  const remaining = response.headers.get('x-ratelimit-remaining')
  if (response.status === 429 || (remaining === '0' && response.status === 403))
    return new GitHubError('rate-limited', 'GitHub API rate limit exceeded.', getResetAt(response))
  return new GitHubError('http', `GitHub responded with ${response.status} while loading ${name}.`)
}

const getIssuesUrl = (repository: Repository, state: GitHubIssueState, page: number, perPage: number): string => {
  const url = new URL(`/repos/${encodeURIComponent(repository.owner)}/${encodeURIComponent(repository.repo)}/issues`, apiUrl)
  url.searchParams.set('state', state)
  url.searchParams.set('sort', 'updated')
  url.searchParams.set('direction', 'desc')
  url.searchParams.set('per_page', String(perPage))
  url.searchParams.set('page', String(page))
  return url.href
}

export const isAbortError = (error: unknown): boolean => typeof error === 'object' && error !== null && 'name' in error && error.name === 'AbortError'

const fetchJson: Fetch = (url, signal) =>
  globalThis.fetch(url, {
    headers: { Accept: 'application/vnd.github+json' },
    ...(signal && { signal }),
  })

export const createGitHubClient = (fetchImpl: Fetch = fetchJson): GitHubClient => {
  const loadPage = async (
    repository: Repository,
    state: GitHubIssueState,
    page: number,
    perPage: number,
    signal?: Readonly<AbortSignal>,
  ): Promise<readonly unknown[]> => {
    let response: Response
    try {
      response = await fetchImpl(getIssuesUrl(repository, state, page, perPage), signal)
    } catch (error) {
      if (isAbortError(error)) throw error
      throw new GitHubError('network', 'Could not reach GitHub.')
    }
    if (!response.ok) throw toResponseError(response, repository)
    let json: unknown
    try {
      json = await response.json()
    } catch (error) {
      if (isAbortError(error)) throw error
      json = undefined
    }
    if (!Array.isArray(json)) throw new GitHubError('invalid-response', 'GitHub returned an unexpected response.')
    return json
  }
  const loadOpen = async (repository: Repository, signal?: Readonly<AbortSignal>): Promise<readonly unknown[]> => {
    const items: unknown[] = []
    for (let page = 1; page <= maxOpenPages; page++) {
      const pageItems = await loadPage(repository, 'open', page, pageSize, signal)
      items.push(...pageItems)
      if (pageItems.length < pageSize) break
    }
    return items
  }
  return {
    async loadIssues(repository, signal): Promise<readonly GitHubIssue[]> {
      const [open, closed] = await Promise.all([loadOpen(repository, signal), loadPage(repository, 'closed', 1, closedLimit, signal)])
      const seen = new Set<number>()
      const issues: GitHubIssue[] = []
      for (const item of [...open, ...closed]) {
        const issue = toIssue(item)
        if (!issue || seen.has(issue.number)) continue
        seen.add(issue.number)
        issues.push(issue)
      }
      return issues
    },
  }
}
