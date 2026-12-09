const githubPathRegex = /(?:^|\/)github\/?$/
const ownerRegex = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i
const repoRegex = /^[\w.-]{1,100}$/
const issueNumberRegex = /^[1-9]\d{0,9}$/
const gitSuffixRegex = /\.git$/

// Owner used for the short `/github#repository` form.
const defaultOwner = 'lvce-editor'

export interface Repository {
  readonly owner: string
  readonly repo: string
}

export type RepositoryHash =
  | {
      readonly issueNumber?: number
      readonly repository: Repository
      readonly type: 'repository'
    }
  | { readonly type: 'invalid' | 'none' }

export const getUrl = (href: string): URL | undefined => (URL.canParse(href) ? new URL(href) : undefined)

export const isGitHubPath = (pathname: string): boolean => githubPathRegex.test(pathname)

export const getGitHubPath = (href: string, assetDir: string): string => {
  const assetPath = new URL(assetDir, href).pathname
  const pathPrefix = assetPath.slice(0, assetPath.lastIndexOf('/'))
  return `${pathPrefix}/github`
}

const isValidRepo = (repo: string): boolean => repoRegex.test(repo) && repo !== '.' && repo !== '..'

const toRepository = (owner: string, repo: string): Repository | undefined => {
  const name = repo.replace(gitSuffixRegex, '')
  if (!ownerRegex.test(owner) || !isValidRepo(name)) return undefined
  return { owner, repo: name }
}

const parseSegments = (segments: readonly string[]): Repository | undefined => {
  if (segments.length === 1) return toRepository(defaultOwner, segments[0])
  if (segments.length === 2) return toRepository(segments[0], segments[1])
  return undefined
}

// Accepts `owner/repo`, a bare repository name (owned by `lvce-editor`) or a
// github.com repository URL.
export const parseRepositoryInput = (value: string): Repository | undefined => {
  const trimmed = value.trim()
  if (!trimmed) return undefined
  const url = getUrl(trimmed)
  if (url) {
    if (url.protocol !== 'https:' || url.hostname !== 'github.com') return undefined
    const [owner = '', repo = ''] = url.pathname.split('/').filter(Boolean)
    return toRepository(owner, repo)
  }
  return parseSegments(trimmed.split('/'))
}

export const getRepositoryName = ({ owner, repo }: Repository): string => `${owner}/${repo}`

export const getRepositoryUrl = (repository: Repository): string => `https://github.com/${getRepositoryName(repository)}`

export const getRepositoryHash = (repository: Repository, issueNumber?: number): string => {
  const hash = `#${getRepositoryName(repository)}`
  return issueNumber === undefined ? hash : `${hash}/issues/${issueNumber}`
}

const decode = (value: string): string | undefined => {
  try {
    return decodeURIComponent(value)
  } catch {
    return undefined
  }
}

export const parseRepositoryHash = (href: string): RepositoryHash => {
  const url = getUrl(href)
  if (!url || !isGitHubPath(url.pathname) || url.hash.length <= 1) return { type: 'none' }
  const segments = url.hash.slice(1).split('/').map(decode)
  if (segments.some((segment) => !segment)) return { type: 'invalid' }
  const parts = segments as readonly string[]
  if (parts.length > 2 && parts.at(-2) === 'issues') {
    const issue = parts.at(-1) ?? ''
    const repository = parseSegments(parts.slice(0, -2))
    if (!repository || !issueNumberRegex.test(issue)) return { type: 'invalid' }
    return {
      issueNumber: Number(issue),
      repository,
      type: 'repository',
    }
  }
  const repository = parseSegments(parts)
  return repository ? { repository, type: 'repository' } : { type: 'invalid' }
}
