import { expect, test } from '@jest/globals'
import { createGitHubClient, GitHubError, toIssue } from '../src/parts/GitHub/GitHub.ts'

const repository = { owner: 'lvce-editor', repo: 'example' }

interface JsonOptions {
  readonly headers?: Readonly<Record<string, string>>
  readonly status?: number
}

const json = (body: unknown, { headers = {}, status = 200 }: JsonOptions = {}): Promise<Response> =>
  Promise.resolve(Response.json(body, { headers: { ...headers }, status }))

const issue = (number: number, extra: Readonly<Record<string, unknown>> = {}): Record<string, unknown> => ({
  assignees: [],
  html_url: `https://github.com/lvce-editor/example/issues/${number}`,
  labels: [],
  number,
  state: 'open',
  title: `Issue ${number}`,
  ...extra,
})

test('maps GitHub issue fields', () => {
  expect(
    toIssue({
      assignees: [
        {
          avatar_url: 'https://avatars.githubusercontent.com/u/2?v=4',
          login: 'alice',
        },
        { login: '' },
      ],
      body: 'Body',
      closed_at: '2026-12-02T00:00:00Z',
      comments: 3,
      created_at: '2026-12-01T00:00:00Z',
      html_url: 'https://github.com/lvce-editor/example/issues/7',
      labels: [{ color: 'D73A4A', name: 'bug' }, { color: 'invalid', name: 'x' }, 'plain', ''],
      milestone: { title: 'December' },
      number: 7,
      state: 'closed',
      state_reason: 'not_planned',
      title: 'Title',
      updated_at: '2026-12-03T00:00:00Z',
      user: {
        avatar_url: 'https://evil.example/avatar.png',
        login: 'bob',
      },
    }),
  ).toStrictEqual({
    assignees: [
      {
        avatarUrl: 'https://avatars.githubusercontent.com/u/2?v=4&s=40',
        login: 'alice',
      },
    ],
    author: { avatarUrl: '', login: 'bob' },
    body: 'Body',
    closedAt: '2026-12-02T00:00:00Z',
    comments: 3,
    createdAt: '2026-12-01T00:00:00Z',
    htmlUrl: 'https://github.com/lvce-editor/example/issues/7',
    labels: [
      { color: 'd73a4a', name: 'bug' },
      { color: '', name: 'x' },
      { color: '', name: 'plain' },
    ],
    milestone: 'December',
    number: 7,
    state: 'closed',
    stateReason: 'not_planned',
    title: 'Title',
    updatedAt: '2026-12-03T00:00:00Z',
  })
})

test('ignores pull requests and malformed items', () => {
  expect(toIssue(issue(1, { pull_request: {} }))).toBeUndefined()
  expect(toIssue({ number: 'x', title: 'a' })).toBeUndefined()
  expect(toIssue({ number: 1, title: '' })).toBeUndefined()
  expect(toIssue(null)).toBeUndefined()
  expect(toIssue(issue(1, { html_url: 'javascript:alert(1)' }))?.htmlUrl).toBe('')
})

test('loads open and closed issues without pull requests', async () => {
  const urls: string[] = []
  const client = createGitHubClient((url) => {
    urls.push(url)
    const state = new URL(url).searchParams.get('state')
    return json(state === 'closed' ? [issue(3, { state: 'closed' }), issue(4, { pull_request: {} })] : [issue(1), issue(2), issue(1)])
  })
  const issues = await client.loadIssues(repository)
  expect(issues.map(({ number }) => number)).toStrictEqual([1, 2, 3])
  expect(urls).toStrictEqual([
    'https://api.github.com/repos/lvce-editor/example/issues?state=open&sort=updated&direction=desc&per_page=100&page=1',
    'https://api.github.com/repos/lvce-editor/example/issues?state=closed&sort=updated&direction=desc&per_page=30&page=1',
  ])
})

test('pages through open issues up to three pages', async () => {
  const pages: string[] = []
  const client = createGitHubClient((url) => {
    const params = new URL(url).searchParams
    if (params.get('state') === 'closed') return json([])
    const page = Number(params.get('page'))
    pages.push(String(page))
    return json(Array.from({ length: 100 }, (_, index) => issue(page * 1000 + index)))
  })
  const issues = await client.loadIssues(repository)
  expect(pages).toStrictEqual(['1', '2', '3'])
  expect(issues).toHaveLength(300)
})

test('reports missing repositories', async () => {
  const client = createGitHubClient(() => json({}, { status: 404 }))
  await expect(client.loadIssues(repository)).rejects.toMatchObject({
    kind: 'not-found',
    message: 'Repository lvce-editor/example was not found or its issues are not public.',
  })
})

test('reports rate limits with the reset time', async () => {
  const client = createGitHubClient(() => json({}, { headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1000' }, status: 403 }))
  await expect(client.loadIssues(repository)).rejects.toBeInstanceOf(GitHubError)
  await expect(client.loadIssues(repository)).rejects.toMatchObject({ kind: 'rate-limited', resetAt: 1_000_000 })
})

test('reports other HTTP, network and response errors', async () => {
  await expect(createGitHubClient(() => json({}, { status: 500 })).loadIssues(repository)).rejects.toMatchObject({ kind: 'http' })
  await expect(createGitHubClient(() => Promise.reject(new TypeError('offline'))).loadIssues(repository)).rejects.toMatchObject({ kind: 'network' })
  await expect(createGitHubClient(() => json({ message: 'x' })).loadIssues(repository)).rejects.toMatchObject({ kind: 'invalid-response' })
  await expect(createGitHubClient(() => Promise.resolve(new Response('not json'))).loadIssues(repository)).rejects.toMatchObject({
    kind: 'invalid-response',
  })
})

test('propagates aborts', async () => {
  const abort = new DOMException('Aborted', 'AbortError')
  await expect(createGitHubClient(() => Promise.reject(abort)).loadIssues(repository)).rejects.toBe(abort)
})
