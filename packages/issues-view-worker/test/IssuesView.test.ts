import type { ViewContext } from '@lvce-editor/api'
import { expect, test } from '@jest/globals'
import { text } from '@lvce-editor/virtual-dom-worker'
import type { GitHubClient, GitHubIssue } from '../src/parts/GitHub/GitHub.ts'
import { GitHubError } from '../src/parts/GitHub/GitHub.ts'
import { createInstance, view, viewId, type IssuesHost } from '../src/parts/IssuesView/IssuesView.ts'

const base = 'https://lvce-editor.github.io/issues-view-worker/github/'

const issue = (number: number, extra: Partial<GitHubIssue> = {}): GitHubIssue => ({
  assignees: [],
  author: undefined,
  body: `Body ${number}`,
  closedAt: '',
  comments: 0,
  createdAt: '',
  htmlUrl: '',
  labels: [],
  milestone: '',
  number,
  state: 'open',
  stateReason: '',
  title: `Issue ${number}`,
  updatedAt: '',
  ...extra,
})

interface Harness {
  readonly calls: unknown[][]
  readonly context: ViewContext
  readonly host: IssuesHost
  href: string
  readonly loads: string[]
  readonly rerenders: () => number
}

const createHarness = (href: string, loadIssues?: GitHubClient['loadIssues'], state?: unknown): Harness => {
  let rerenders = 0
  const calls: unknown[][] = []
  const loads: string[] = []
  const harness: Harness = {
    calls,
    context: {
      requestRerender: async () => {
        rerenders++
      },
      showContextMenu: async () => {},
      state,
      uid: 1,
      viewId,
    },
    host: {
      client: {
        loadIssues:
          loadIssues ??
          (async (repository): Promise<readonly GitHubIssue[]> => {
            loads.push(`${repository.owner}/${repository.repo}`)
            return [issue(1), issue(2, { assignees: [{ avatarUrl: '', login: 'a' }] })]
          }),
      },
      delay: async () => {},
      execute: async (id: string, ...args: readonly unknown[]): Promise<unknown> => {
        calls.push([id, ...args])
        if (id === 'Layout.getHref') return harness.href
        if (id === 'Layout.setHash') {
          harness.href = harness.href.split('#', 1)[0] + String(args[0])
        }
        return undefined
      },
      now: () => 0,
      renderMarkdown: async (markdown) => [text(`md:${markdown}`)],
    },
    href,
    loads,
    rerenders: () => rerenders,
  }
  return harness
}

const getText = (instance: Readonly<{ render: () => unknown }>): string => JSON.stringify(instance.render())

test('shows the repository picker without a repository', async () => {
  const harness = createHarness(base)
  const instance = await createInstance(harness.host, harness.context)
  await instance.whenIdle()
  expect(getText(instance)).toContain('GitHubWelcome')
  expect(instance.renderTitle?.()).toBe('GitHub Issues')
  expect(instance.saveState?.()).toStrictEqual({})
  expect(harness.loads).toStrictEqual([])
})

test('loads the repository from the URL hash', async () => {
  const harness = createHarness(`${base}#lvce-editor/example`)
  const instance = await createInstance(harness.host, harness.context)
  await instance.whenIdle()
  const state = instance.getState()
  expect(harness.loads).toStrictEqual(['lvce-editor/example'])
  expect(state.loaded).toBe(true)
  expect(state.issues).toHaveLength(2)
  expect(getText(instance)).toContain('GitHubIssuesBoard')
  expect(instance.renderTitle?.()).toBe('lvce-editor/example · Issues')
  expect(instance.saveState?.()).toStrictEqual({
    owner: 'lvce-editor',
    repo: 'example',
  })
  expect(harness.rerenders()).toBeGreaterThan(0)
})

test('restores a saved repository and reflects it in the URL', async () => {
  const harness = createHarness(base, undefined, {
    owner: 'lvce-editor',
    repo: 'saved',
  })
  const instance = await createInstance(harness.host, harness.context)
  await instance.whenIdle()
  expect(harness.loads).toStrictEqual(['lvce-editor/saved'])
  expect(harness.href).toBe(`${base}#lvce-editor/saved`)
})

test('reports invalid hashes', async () => {
  const harness = createHarness(`${base}#a/b/c/d`)
  const instance = await createInstance(harness.host, harness.context)
  expect(instance.getState().error?.kind).toBe('invalid-repository')
})

test('opens, renders and closes an issue', async () => {
  const harness = createHarness(`${base}#lvce-editor/example`)
  const instance = await createInstance(harness.host, harness.context)
  await instance.whenIdle()
  await instance.handleEvent?.({ name: 'github-issue:1', type: 'click' })
  await instance.whenIdle()
  expect(instance.getState().selectedIssueNumber).toBe(1)
  expect(getText(instance)).toContain('md:Body 1')
  expect(harness.href).toBe(`${base}#lvce-editor/example/issues/1`)
  expect(instance.getContext?.()).toStrictEqual({ issueDialogOpen: true })
  expect(instance.renderFocus?.({ issueDialogOpen: false }, { issueDialogOpen: true })).toBe('.GitHubIssueDialog')

  await instance.handleDialogKeyDown('Enter')
  expect(instance.getState().selectedIssueNumber).toBe(1)
  await instance.handleDialogKeyDown('Escape')
  await instance.whenIdle()
  expect(instance.getState().selectedIssueNumber).toBeUndefined()
  expect(harness.href).toBe(`${base}#lvce-editor/example`)
  expect(instance.renderFocus?.({ issueDialogOpen: true }, { issueDialogOpen: false })).toBe('[name="github-issue:1"]')

  await instance.handleEvent?.({ name: 'github-issue:2', type: 'click' })
  await instance.handleEvent?.({ name: 'github-issue-overlay', type: 'click' })
  expect(instance.getState().selectedIssueNumber).toBeUndefined()
  await instance.handleEvent?.({ name: 'github-issue:2', type: 'click' })
  await instance.handleEvent?.({ name: 'github-issue-close', type: 'click' })
  expect(instance.getState().selectedIssueNumber).toBeUndefined()
  await instance.handleEvent?.({ name: 'github-issue:99', type: 'click' })
  expect(instance.getState().selectedIssueNumber).toBeUndefined()
})

test('keeps plain text when Markdown rendering fails', async () => {
  const harness = createHarness(`${base}#lvce-editor/example`)
  const host = {
    ...harness.host,
    renderMarkdown: (): Promise<never> => Promise.reject(new Error('unavailable')),
  }
  const instance = await createInstance(host, harness.context)
  await instance.whenIdle()
  await instance.handleEvent?.({ name: 'github-issue:1', type: 'click' })
  expect(instance.getState().selectedIssueBody).toBeUndefined()
  expect(getText(instance)).toContain('GitHubIssueBodyText')
})

test('opens a linked issue after loading', async () => {
  const harness = createHarness(`${base}#lvce-editor/example/issues/2`)
  const instance = await createInstance(harness.host, harness.context)
  await instance.whenIdle()
  expect(instance.getState().selectedIssueNumber).toBe(2)
  expect(getText(instance)).toContain('md:Body 2')
})

test('drops a linked issue that does not exist', async () => {
  const harness = createHarness(`${base}#lvce-editor/example/issues/9`)
  const instance = await createInstance(harness.host, harness.context)
  await instance.whenIdle()
  expect(instance.getState().selectedIssueNumber).toBeUndefined()
  expect(harness.href).toBe(`${base}#lvce-editor/example`)
})

test('filters issues and opens another repository', async () => {
  const harness = createHarness(`${base}#lvce-editor/example`)
  const instance = await createInstance(harness.host, harness.context)
  await instance.whenIdle()
  await instance.handleEvent?.({
    name: 'github-filter',
    type: 'input',
    value: 'Issue 2',
  })
  expect(instance.getState().filter).toBe('Issue 2')
  await instance.handleEvent?.({
    name: 'github-repository',
    type: 'input',
    value: 'invalid repo',
  })
  await instance.handleEvent?.({
    name: 'github-open-repository',
    type: 'submit',
  })
  expect(instance.getState().error?.kind).toBe('invalid-repository')

  await instance.handleEvent?.({
    name: 'github-repository',
    type: 'input',
    value: 'https://github.com/lvce-editor/other',
  })
  await instance.handleEvent?.({
    name: 'github-open-repository',
    type: 'submit',
  })
  await instance.whenIdle()
  expect(instance.getState()).toMatchObject({
    error: undefined,
    filter: '',
    repository: { owner: 'lvce-editor', repo: 'other' },
    repositoryInput: 'lvce-editor/other',
  })
  expect(harness.loads).toStrictEqual(['lvce-editor/example', 'lvce-editor/other'])
  expect(harness.href).toBe(`${base}#lvce-editor/other`)

  await instance.handleEvent?.({
    name: 'github-repository',
    type: 'input',
    value: 'LVCE-EDITOR/OTHER',
  })
  await instance.handleEvent?.({
    name: 'github-open-repository',
    type: 'submit',
  })
  await instance.handleEvent?.({ name: 'github-refresh', type: 'click' })
  await instance.whenIdle()
  expect(harness.loads).toHaveLength(4)
})

test('shows load errors', async () => {
  const harness = createHarness(`${base}#lvce-editor/example`, () =>
    Promise.reject(new GitHubError('rate-limited', 'GitHub API rate limit exceeded.', 90_000)),
  )
  const instance = await createInstance(harness.host, harness.context)
  await instance.whenIdle()
  expect(instance.getState()).toMatchObject({
    error: {
      kind: 'rate-limited',
      message: 'GitHub API rate limit exceeded. Try again in 2 minutes.',
    },
    loading: false,
  })
  expect(getText(instance)).toContain('GitHubError-rate-limited')
})

test('shows unexpected load errors', async () => {
  const harness = createHarness(`${base}#lvce-editor/example`, () => Promise.reject(new Error('boom')))
  const instance = await createInstance(harness.host, harness.context)
  await instance.whenIdle()
  expect(instance.getState().error).toStrictEqual({
    kind: 'unknown',
    message: 'Could not load GitHub issues.',
  })
})

test('ignores results after disposal and aborted loads', async () => {
  const { promise, resolve } = Promise.withResolvers<readonly GitHubIssue[]>()
  const harness = createHarness(`${base}#lvce-editor/example`, () => promise)
  const instance = await createInstance(harness.host, harness.context)
  instance.dispose?.()
  resolve([issue(1)])
  await instance.whenIdle()
  expect(instance.getState().loaded).toBe(false)
})

test('asks again for a render when the editor has not mounted the view yet', async () => {
  const { promise, resolve } = Promise.withResolvers<readonly GitHubIssue[]>()
  const harness = createHarness(`${base}#lvce-editor/example`, () => promise)
  let requests = 0
  const context: ViewContext = {
    ...harness.context,
    requestRerender: async () => {
      requests++
      if (requests === 1) throw new Error('view not mounted')
      // The editor ignores the second request and handles the third.
      if (requests === 3) await instance.render()
    },
  }
  const instance = await createInstance(harness.host, context)
  resolve([issue(1)])
  await instance.whenIdle()
  expect(instance.getState().loaded).toBe(true)
  expect(requests).toBe(3)
})

test('stops asking for renders after the view is disposed', async () => {
  const { promise, resolve } = Promise.withResolvers<readonly GitHubIssue[]>()
  const harness = createHarness(`${base}#lvce-editor/example`, () => promise)
  let requests = 0
  const context: ViewContext = {
    ...harness.context,
    requestRerender: async () => {
      requests++
      instance.dispose?.()
    },
  }
  const instance = await createInstance(harness.host, context)
  resolve([issue(1)])
  await instance.whenIdle()
  expect(requests).toBe(1)
})

test('works without URL commands', async () => {
  const harness = createHarness(base)
  const host = {
    ...harness.host,
    execute: (): Promise<never> => Promise.reject(new Error('missing')),
  }
  const instance = await createInstance(host)
  expect(getText(instance)).toContain('GitHubWelcome')
})

test('describes the view', () => {
  expect(view).toMatchObject({ id: 'github.views.issues', kind: 'virtualDom' })
})
