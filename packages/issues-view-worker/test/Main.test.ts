import { expect, test } from '@jest/globals'
import { showIssues, showIssuesForGitHubPath } from '../src/parts/Main/Main.ts'

type Execute = (id: string, ...args: readonly unknown[]) => Promise<unknown>

const createExecute = (href: unknown): { readonly calls: readonly (readonly unknown[])[]; readonly execute: Execute } => {
  const calls: (readonly unknown[])[] = []
  const execute: Execute = async (id, ...args) => {
    calls.push([id, ...args])
    if (id === 'Layout.getHref') return href
    if (id === 'Layout.getAssetDir') return '/issues-view-worker/b62a4d3'
    return undefined
  }
  return { calls, execute }
}

test('navigates to the github route and focuses the view', async () => {
  const { calls, execute } = createExecute('https://lvce-editor.github.io/issues-view-worker/?x=1')
  await showIssues(execute)
  expect(calls).toStrictEqual([
    ['Layout.getHref'],
    ['Layout.getAssetDir'],
    ['Layout.setPathName', '/issues-view-worker/github?x=1'],
    ['SideBar.show', 'github.views.issues', true],
    ['Layout.enterSideBarFocusMode', 'primary', true],
  ])
})

test('keeps desktop URLs and an existing github route', async () => {
  for (const href of ['lvce://app/index.html', 'https://lvce-editor.github.io/issues-view-worker/github/#a/b']) {
    const { calls, execute } = createExecute(href)
    await showIssues(execute)
    expect(calls.map(([id]) => id)).toStrictEqual(['Layout.getHref', 'SideBar.show', 'Layout.enterSideBarFocusMode'])
  }
})

test('focuses the view on startup only for the github route', async () => {
  const { calls, execute } = createExecute('https://lvce-editor.github.io/issues-view-worker/github/')
  await showIssuesForGitHubPath(execute)
  expect(calls).toHaveLength(3)
  const { calls: other, execute: executeOther } = createExecute('https://example.com/')
  await showIssuesForGitHubPath(executeOther)
  expect(other).toStrictEqual([['Layout.getHref']])
  await showIssuesForGitHubPath(() => Promise.reject(new Error('missing')))
  await expect(showIssues(() => Promise.reject(new Error('missing')))).rejects.toThrow('missing')
})
