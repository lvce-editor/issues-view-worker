import assert from 'node:assert/strict'
import type { Browser, BrowserContext, Page, Route } from 'playwright'

const avatar = (id: number): string => `https://avatars.githubusercontent.com/u/${id}?v=4`

const user = (login: string, id: number): Record<string, unknown> => ({
  avatar_url: avatar(id),
  login,
})

const issues = {
  closed: [
    {
      assignees: [],
      body: '',
      closed_at: '2026-11-30T10:00:00Z',
      comments: 0,
      created_at: '2026-11-01T10:00:00Z',
      html_url: 'https://github.com/lvce-editor/example/issues/3',
      labels: [],
      number: 3,
      state: 'closed',
      state_reason: 'completed',
      title: 'Fix the welcome screen',
      updated_at: '2026-11-30T10:00:00Z',
      user: user('levivilet', 1),
    },
    {
      html_url: 'https://github.com/lvce-editor/example/pull/4',
      number: 4,
      pull_request: {},
      state: 'closed',
      title: 'A pull request is not an issue',
    },
  ],
  open: [
    {
      assignees: [user('octocat', 2)],
      body: '## Steps\n\nAssign this issue to **Copilot**.',
      comments: 2,
      created_at: '2026-12-01T10:00:00Z',
      html_url: 'https://github.com/lvce-editor/example/issues/2',
      labels: [{ color: 'd73a4a', name: 'bug' }],
      milestone: { title: 'December' },
      number: 2,
      state: 'open',
      title: 'Crash when opening a large file',
      updated_at: '2026-12-08T10:00:00Z',
      user: user('levivilet', 1),
    },
    {
      assignees: [],
      body: 'Support GitHub issues.',
      comments: 0,
      created_at: '2026-12-02T10:00:00Z',
      html_url: 'https://github.com/lvce-editor/example/issues/1',
      labels: [{ color: 'a2eeef', name: 'enhancement' }],
      number: 1,
      state: 'open',
      title: 'Add a GitHub issues board',
      updated_at: '2026-12-07T10:00:00Z',
      user: user('levivilet', 1),
    },
  ],
}

const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64')

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Expose-Headers': 'X-RateLimit-Remaining, X-RateLimit-Reset',
}

const fulfillGitHub = async (route: Route, requests: string[]): Promise<void> => {
  const url = new URL(route.request().url())
  requests.push(`${url.pathname}?state=${url.searchParams.get('state')}`)
  if (url.pathname === '/repos/lvce-editor/example/issues') {
    const state = url.searchParams.get('state') === 'closed' ? 'closed' : 'open'
    await route.fulfill({
      body: JSON.stringify(issues[state]),
      contentType: 'application/json',
      headers: corsHeaders,
    })
    return
  }
  if (url.pathname === '/repos/lvce-editor/rate-limited/issues') {
    await route.fulfill({
      body: JSON.stringify({ message: 'API rate limit exceeded' }),
      contentType: 'application/json',
      headers: {
        ...corsHeaders,
        'X-RateLimit-Remaining': '0',
        'X-RateLimit-Reset': String(Math.floor(Date.now() / 1000) + 600),
      },
      status: 403,
    })
    return
  }
  await route.fulfill({
    body: JSON.stringify({ message: 'Not Found' }),
    contentType: 'application/json',
    headers: corsHeaders,
    status: 404,
  })
}

// Printed when a scenario fails, to diagnose lost workbench renders.
const consoleMessages: string[] = []

const createContext = async (browser: Browser, requests: string[]): Promise<BrowserContext> => {
  const context = await browser.newContext({
    viewport: { height: 800, width: 1280 },
  })
  context.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') {
      consoleMessages.push(`${message.type()}: ${message.text().slice(0, 500)}`)
    }
  })
  await context.route('https://api.github.com/**', (route) => fulfillGitHub(route, requests))
  await context.route('https://avatars.githubusercontent.com/**', (route) => route.fulfill({ body: pixel, contentType: 'image/png' }))
  return context
}

const getColumn = (page: Page, title: string) =>
  page.locator('.GitHubIssuesColumn').filter({
    has: page.getByRole('heading', { level: 2, name: title }),
  })

const testBoard = async (browser: Browser, baseUrl: string): Promise<void> => {
  const requests: string[] = []
  const context = await createContext(browser, requests)
  try {
    const page = await context.newPage()
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(`${baseUrl}github/#lvce-editor/example`)
    const board = page.locator('.GitHubIssuesBoard')
    await board.waitFor()
    await page.getByRole('heading', { level: 1, name: 'lvce-editor/example' }).waitFor()

    const todo = getColumn(page, 'Todo')
    const inProgress = getColumn(page, 'In Progress')
    const done = getColumn(page, 'Done')
    await todo.getByText('Add a GitHub issues board').waitFor()
    assert.equal(await todo.locator('.GitHubIssueCard').count(), 1)
    assert.equal(await inProgress.locator('.GitHubIssueCard').count(), 1)
    assert.equal(await done.locator('.GitHubIssueCard').count(), 1)
    assert.equal(await done.getByText('A pull request is not an issue').count(), 0, 'pull requests must not be shown as issues')
    assert.equal(await inProgress.locator('.GitHubIssuesColumnCount').textContent(), '1')
    const bugCard = inProgress.locator('.GitHubIssueCard')
    await bugCard.getByText('example #2').waitFor()
    const label = bugCard.locator('.GitHubLabel', { hasText: 'bug' })
    assert.equal(await label.evaluate((element) => getComputedStyle(element).backgroundColor), 'rgb(215, 58, 74)', 'labels use their GitHub color')
    await bugCard.locator('img.GitHubAvatar[alt="octocat"]').waitFor()

    const boardBox = await board.boundingBox()
    assert.ok(boardBox)
    assert.ok(boardBox.width > 1000, `the issues board should fill the window, got ${boardBox.width}px`)

    await page.getByRole('searchbox', { name: 'Filter issues' }).fill('enhancement')
    await todo.getByText('Add a GitHub issues board').waitFor()
    await inProgress.getByText('No issues').waitFor()
    await page.getByRole('searchbox', { name: 'Filter issues' }).fill('')
    await inProgress.getByText('Crash when opening a large file').waitFor()

    await bugCard.click()
    const dialog = page.getByRole('dialog', {
      name: 'Crash when opening a large file #2',
    })
    await dialog.waitFor()
    await dialog.getByRole('heading', { name: 'Steps' }).waitFor()
    await dialog.locator('strong', { hasText: 'Copilot' }).waitFor()
    await dialog.getByText('December').waitFor()
    assert.equal(await dialog.getByRole('link', { name: 'Open on GitHub' }).getAttribute('href'), 'https://github.com/lvce-editor/example/issues/2')
    await page.waitForURL((url) => url.hash === '#lvce-editor/example/issues/2')
    // The dialog takes focus so that Escape reaches it.
    await page.waitForFunction(() => document.activeElement?.closest('[role="dialog"]') !== null)
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'detached' })
    await page.waitForURL((url) => url.hash === '#lvce-editor/example')

    // Reloading a deep link restores the board and the selected issue.
    await page.goto(`${baseUrl}github/#lvce-editor/example/issues/1`)
    await page.reload()
    const linkedDialog = page.getByRole('dialog', {
      name: 'Add a GitHub issues board #1',
    })
    await linkedDialog.waitFor()
    await linkedDialog.getByRole('button', { name: 'Close' }).click()
    await linkedDialog.waitFor({ state: 'detached' })

    // The short form uses the lvce-editor organization.
    await page.goto(`${baseUrl}github/#example`)
    await page.reload()
    await page.getByRole('heading', { level: 1, name: 'lvce-editor/example' }).waitFor()
    await getColumn(page, 'Todo').getByText('Add a GitHub issues board').waitFor()

    assert.ok(
      requests.includes('/repos/lvce-editor/example/issues?state=open') && requests.includes('/repos/lvce-editor/example/issues?state=closed'),
      `expected open and closed issue requests, got ${requests.join(', ')}`,
    )
    assert.deepEqual(errors, [], 'the board should load without page errors')
  } finally {
    await context.close()
  }
  process.stdout.write('GitHub issues board: pass\n')
}

const testRepositoryPicker = async (browser: Browser, baseUrl: string): Promise<void> => {
  const requests: string[] = []
  const context = await createContext(browser, requests)
  try {
    const page = await context.newPage()
    await page.goto(`${baseUrl}github/`)
    const welcome = page.locator('.GitHubWelcome')
    await welcome.getByRole('heading', { level: 1, name: 'GitHub Issues' }).waitFor()
    const input = welcome.getByRole('textbox', { name: 'Repository' })

    await input.fill('not a repository')
    await welcome.getByRole('button', { name: 'Open' }).click()
    await welcome.getByRole('alert').getByText('Enter a repository as owner/repository.').waitFor()

    await input.fill('lvce-editor/missing')
    await welcome.getByRole('button', { name: 'Open' }).click()
    await page.getByRole('alert').getByText('Repository lvce-editor/missing was not found').waitFor()
    await page.waitForURL((url) => url.hash === '#lvce-editor/missing')

    const toolbarInput = page.locator('.GitHubIssuesToolbar').getByRole('textbox', { name: 'Repository' })
    await toolbarInput.fill('lvce-editor/rate-limited')
    await toolbarInput.press('Enter')
    await page.getByRole('alert').getByText('GitHub API rate limit exceeded. Try again in 10 minutes.').waitFor()

    await toolbarInput.fill('https://github.com/lvce-editor/example')
    await toolbarInput.press('Enter')
    await page.waitForURL((url) => url.hash === '#lvce-editor/example')
    await getColumn(page, 'Todo').getByText('Add a GitHub issues board').waitFor()
    assert.equal(await page.getByRole('alert').count(), 0)
  } finally {
    await context.close()
  }
  process.stdout.write('GitHub repository picker and errors: pass\n')
}

export const testIssuesView = async (browser: Browser, baseUrl: string): Promise<void> => {
  try {
    await testBoard(browser, baseUrl)
    await testRepositoryPicker(browser, baseUrl)
  } catch (error) {
    process.stderr.write(`Browser console:\n${consoleMessages.join('\n')}\n`)
    throw error
  }
}
