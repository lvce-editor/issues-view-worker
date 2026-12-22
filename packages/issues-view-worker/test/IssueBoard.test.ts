import { expect, test } from '@jest/globals'
import type { GitHubIssue } from '../src/parts/GitHub/GitHub.ts'
import { getColumnId, getColumns, matchesFilter } from '../src/parts/IssueBoard/IssueBoard.ts'
import { getLabelTextColor, renderLabelCss } from '../src/parts/LabelColor/LabelColor.ts'

const issue = (number: number, extra: Partial<GitHubIssue> = {}): GitHubIssue => ({
  assignees: [],
  author: { avatarUrl: '', login: 'bob' },
  body: '',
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
  updatedAt: '2026-12-01T00:00:00Z',
  ...extra,
})

const alice = { avatarUrl: '', login: 'alice' }

test('assigns issues to project columns', () => {
  expect(getColumnId(issue(1))).toBe('todo')
  expect(getColumnId(issue(2, { assignees: [alice] }))).toBe('in-progress')
  expect(getColumnId(issue(3, { assignees: [alice], state: 'closed' }))).toBe('done')
})

test('sorts columns by most recent update', () => {
  const columns = getColumns([
    issue(1, { updatedAt: '2026-12-01T00:00:00Z' }),
    issue(2, { updatedAt: '2026-12-03T00:00:00Z' }),
    issue(3, { updatedAt: 'invalid' }),
    issue(4, { updatedAt: 'invalid' }),
  ])
  expect(columns.map(({ id }) => id)).toStrictEqual(['todo', 'in-progress', 'done'])
  expect(columns[0].issues.map(({ number }) => number)).toStrictEqual([2, 1, 4, 3])
})

test('filters by number, title, label, assignee, author and milestone', () => {
  const bug = issue(12, {
    assignees: [alice],
    labels: [{ color: 'd73a4a', name: 'bug' }],
    milestone: 'December',
    title: 'Crash on start',
  })
  expect(matchesFilter(bug, '')).toBe(true)
  expect(matchesFilter(bug, '#12')).toBe(true)
  expect(matchesFilter(bug, 'CRASH')).toBe(true)
  expect(matchesFilter(bug, 'bug alice')).toBe(true)
  expect(matchesFilter(bug, 'bob december')).toBe(true)
  expect(matchesFilter(bug, 'bug enhancement')).toBe(false)
  expect(getColumns([bug, issue(1)], 'bug')[0].issues).toStrictEqual([])
})

test('chooses readable label text colors', () => {
  expect(getLabelTextColor('ffffff')).toBe('#1f2328')
  expect(getLabelTextColor('c5def5')).toBe('#1f2328')
  expect(getLabelTextColor('000000')).toBe('#ffffff')
  expect(getLabelTextColor('d73a4a')).toBe('#ffffff')
})

test('renders one CSS rule per label color', () => {
  expect(
    renderLabelCss([
      issue(1, {
        labels: [
          { color: 'd73a4a', name: 'bug' },
          { color: '', name: 'plain' },
        ],
      }),
      issue(2, { labels: [{ color: 'd73a4a', name: 'bug' }] }),
    ]),
  ).toBe('.GitHubLabelColor-d73a4a { background-color: #d73a4a; color: #ffffff; }')
})
