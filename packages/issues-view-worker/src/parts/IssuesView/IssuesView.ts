import { executeCommand, markdownToVirtualDom, type View, type ViewContext, type ViewEvent, type VirtualDomViewInstance } from '@lvce-editor/api'
import type { Node } from '../VirtualDom/VirtualDom.ts'
import { createGitHubClient, GitHubError, isAbortError, type GitHubClient } from '../GitHub/GitHub.ts'
import {
  getRepositoryHash,
  getRepositoryName,
  getUrl,
  isGitHubPath,
  parseRepositoryHash,
  parseRepositoryInput,
  type Repository,
} from '../GitHubUrl/GitHubUrl.ts'
import { renderLabelCss } from '../LabelColor/LabelColor.ts'
import {
  closeIssueButtonName,
  filterInputName,
  getSelectedIssue,
  issueCardPrefix,
  issueOverlayName,
  openRepositoryFormName,
  refreshButtonName,
  render,
  repositoryInputName,
  type IssuesState,
  type ViewError,
} from '../Render/Render.ts'

export const viewId = 'github.views.issues'

export interface IssuesHost {
  readonly client: GitHubClient
  readonly delay: (milliseconds: number) => Promise<void>
  readonly execute: typeof executeCommand
  readonly now: () => number
  readonly renderMarkdown: (markdown: string) => Promise<Node>
}

const defaultHost: IssuesHost = {
  client: createGitHubClient(),
  delay: async (milliseconds: number): Promise<void> => {
    const { promise, resolve } = Promise.withResolvers<void>()
    setTimeout(resolve, milliseconds)
    await promise
  },
  execute: executeCommand,
  now: Date.now,
  renderMarkdown: markdownToVirtualDom,
}

interface IssuesViewInstance extends VirtualDomViewInstance {
  readonly getState: () => IssuesState
  readonly handleDialogKeyDown: (key: unknown) => Promise<void>
  readonly whenIdle: () => Promise<void>
}

// Background work can finish before the editor has mounted the view, and the
// editor drops rerender requests for views it has not mounted yet.
const rerenderDelays = [0, 50, 100, 200, 400, 800, 1600, 3200]

const getHref = async (host: IssuesHost): Promise<string> => {
  try {
    const href = await host.execute('Layout.getHref')
    return typeof href === 'string' ? href : ''
  } catch {
    // Older editor builds do not expose URL commands.
    return ''
  }
}

const getSavedRepository = (state: unknown): Repository | undefined => {
  if (typeof state !== 'object' || state === null) return undefined
  const { owner, repo } = state as Record<string, unknown>
  if (typeof owner !== 'string' || typeof repo !== 'string') return undefined
  return parseRepositoryInput(`${owner}/${repo}`)
}

const isSameRepository = (a: Repository | undefined, b: Repository | undefined): boolean =>
  Boolean(a && b && a.owner.toLowerCase() === b.owner.toLowerCase() && a.repo.toLowerCase() === b.repo.toLowerCase())

const formatReset = (resetAt: number | undefined, now: number): string => {
  if (resetAt === undefined) return ''
  const minutes = Math.max(1, Math.ceil((resetAt - now) / 60_000))
  return ` Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`
}

const toViewError = (error: unknown, now: number): ViewError => {
  if (error instanceof GitHubError)
    return {
      kind: error.kind,
      message: error.kind === 'rate-limited' ? `${error.message}${formatReset(error.resetAt, now)}` : error.message,
    }
  return { kind: 'unknown', message: 'Could not load GitHub issues.' }
}

export const createInstance = async (host: IssuesHost, context?: ViewContext): Promise<IssuesViewInstance> => {
  const href = await getHref(host)
  const hash = parseRepositoryHash(href)
  const repository = hash.type === 'repository' ? hash.repository : getSavedRepository(context?.state)
  let state: IssuesState = {
    error:
      hash.type === 'invalid'
        ? {
            kind: 'invalid-repository',
            message: 'The link does not name a GitHub repository.',
          }
        : undefined,
    filter: '',
    issues: [],
    loaded: false,
    loading: false,
    repository,
    repositoryInput: repository ? getRepositoryName(repository) : '',
    selectedIssueBody: undefined,
    selectedIssueNumber: hash.type === 'repository' ? hash.issueNumber : undefined,
  }
  let controller: AbortController | undefined
  let disposed = false
  let pending: Promise<void> = Promise.resolve()
  let markdownGeneration = 0
  let lastSelectedIssueNumber: number | undefined
  let stateVersion = 0
  let renderedVersion = 0

  // Keeps asking for a render until one has picked up the latest background change.
  const requestRerender = async (): Promise<void> => {
    const version = ++stateVersion
    for (const delay of rerenderDelays) {
      if (delay > 0) await host.delay(delay)
      if (disposed || stateVersion !== version || renderedVersion >= version) return
      try {
        await context?.requestRerender()
      } catch {
        // The view may not be mounted yet; try again.
      }
    }
  }

  const track = (promise: Readonly<Promise<void>>): void => {
    const previous = pending
    pending = (async (): Promise<void> => {
      await Promise.all([previous, promise])
    })()
  }

  const setHash = async (hash: string): Promise<void> => {
    try {
      const url = getUrl(await getHref(host))
      if (!url || !isGitHubPath(url.pathname) || url.hash === hash) return
      await host.execute('Layout.setHash', hash)
    } catch {
      // Older editor builds do not expose URL commands.
    }
  }

  const syncHash = (): Promise<void> => {
    const { repository, selectedIssueNumber } = state
    return setHash(repository ? getRepositoryHash(repository, selectedIssueNumber) : '')
  }

  const getMarkdownBody = async (markdown: string): Promise<Node | undefined> => {
    if (!markdown) return undefined
    try {
      return await host.renderMarkdown(markdown)
    } catch {
      // Keep the plain text body when the editor cannot render Markdown.
      return undefined
    }
  }

  // Event handlers await their work and let the host render the result.
  // Requesting another render while an event is being rendered races patches.
  const selectIssue = async (issueNumber: number | undefined): Promise<void> => {
    const generation = ++markdownGeneration
    const issue = state.issues.find(({ number }) => number === issueNumber)
    const body = issue ? await getMarkdownBody(issue.body) : undefined
    if (disposed || generation !== markdownGeneration) return
    if (state.selectedIssueNumber !== undefined) lastSelectedIssueNumber = state.selectedIssueNumber
    state = {
      ...state,
      selectedIssueBody: body,
      selectedIssueNumber: issue ? issueNumber : undefined,
    }
    track(syncHash())
  }

  const renderLinkedIssueBody = async (): Promise<void> => {
    const generation = ++markdownGeneration
    const issue = getSelectedIssue(state)
    const body = issue ? await getMarkdownBody(issue.body) : undefined
    if (!body || disposed || generation !== markdownGeneration || getSelectedIssue(state) !== issue) return
    state = { ...state, selectedIssueBody: body }
    await requestRerender()
  }

  const load = async (): Promise<void> => {
    const { repository } = state
    if (!repository) return
    controller?.abort()
    const current = new AbortController()
    controller = current
    state = { ...state, error: undefined, loading: true }
    try {
      const issues = await host.client.loadIssues(repository, current.signal)
      if (disposed || controller !== current) return
      state = { ...state, issues, loaded: true, loading: false }
      const selected = getSelectedIssue(state)
      if (!selected && state.selectedIssueNumber !== undefined) {
        state = { ...state, selectedIssueNumber: undefined }
        track(syncHash())
      }
      await requestRerender()
      if (selected) await renderLinkedIssueBody()
    } catch (error) {
      if (disposed || controller !== current || isAbortError(error)) return
      state = {
        ...state,
        error: toViewError(error, host.now()),
        loading: false,
      }
      await requestRerender()
    }
  }

  const openRepository = async (): Promise<void> => {
    const repository = parseRepositoryInput(state.repositoryInput)
    if (!repository) {
      state = {
        ...state,
        error: {
          kind: 'invalid-repository',
          message: 'Enter a repository as owner/repository.',
        },
      }
      return
    }
    if (isSameRepository(repository, state.repository)) {
      state = { ...state, repository, selectedIssueNumber: undefined }
    } else {
      controller?.abort()
      state = {
        ...state,
        error: undefined,
        filter: '',
        issues: [],
        loaded: false,
        repository,
        repositoryInput: getRepositoryName(repository),
        selectedIssueBody: undefined,
        selectedIssueNumber: undefined,
      }
    }
    track(syncHash())
    track(load())
  }

  const handleClick = async (name: string | undefined): Promise<void> => {
    if (!name) return
    if (name === refreshButtonName) {
      track(load())
      return
    }
    if (name === closeIssueButtonName || name === issueOverlayName) {
      if (state.selectedIssueNumber !== undefined) await selectIssue(undefined)
      return
    }
    if (!name.startsWith(issueCardPrefix)) return
    const issueNumber = Number(name.slice(issueCardPrefix.length))
    if (state.issues.some((issue) => issue.number === issueNumber)) await selectIssue(issueNumber)
  }

  const handleInput = (name: string | undefined, value: unknown): void => {
    if (typeof value !== 'string') return
    if (name === filterInputName) state = { ...state, filter: value }
    else if (name === repositoryInputName) state = { ...state, repositoryInput: value }
  }

  const instance: IssuesViewInstance = {
    dispose(): void {
      disposed = true
      controller?.abort()
    },
    getContext: (): Readonly<Record<string, boolean>> => ({
      issueDialogOpen: state.selectedIssueNumber !== undefined,
    }),
    getCss: (): string => renderLabelCss(state.issues),
    getState: () => state,
    async handleDialogKeyDown(key: unknown): Promise<void> {
      if (key === 'Escape' && state.selectedIssueNumber !== undefined) await selectIssue(undefined)
    },
    async handleEvent(event: Readonly<ViewEvent>): Promise<void> {
      switch (event.type) {
        case 'click':
          await handleClick(event.name)
          break
        case 'input':
          handleInput(event.name, event.value)
          break
        case 'submit':
          if (event.name === openRepositoryFormName) track(openRepository())
          break
        default:
          break
      }
    },
    render: (): Node => {
      renderedVersion = stateVersion
      return render(state)
    },
    renderFocus: (oldContext: Readonly<Record<string, boolean>>, newContext: Readonly<Record<string, boolean>>): string => {
      if (oldContext.issueDialogOpen === newContext.issueDialogOpen) return ''
      if (newContext.issueDialogOpen) return '.GitHubIssueDialog'
      return lastSelectedIssueNumber === undefined ? '' : `[name="${issueCardPrefix}${lastSelectedIssueNumber}"]`
    },
    renderTitle: (): string => (state.repository ? `${getRepositoryName(state.repository)} · Issues` : 'GitHub Issues'),
    saveState: (): unknown => (state.repository ? { owner: state.repository.owner, repo: state.repository.repo } : {}),
    whenIdle: async (): Promise<void> => {
      let current: Promise<void>
      do {
        current = pending
        await current
      } while (current !== pending)
    },
  }
  if (state.repository) {
    // A repository restored from saved state is reflected in the address.
    if (hash.type !== 'repository') track(syncHash())
    track(load())
  }
  return instance
}

export const view: View<VirtualDomViewInstance> = {
  create: (context) => createInstance(defaultHost, context),
  displayName: 'GitHub Issues',
  eventListeners: [
    {
      name: 'handleDialogKeyDown',
      params: ['handleDialogKeyDown', 'event.key'],
    },
  ],
  icon: 'issues',
  id: viewId,
  kind: 'virtualDom',
  title: 'GitHub Issues',
}
