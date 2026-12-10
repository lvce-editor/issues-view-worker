import type { GitHubIssue } from '../GitHub/GitHub.ts'

const whitespaceRegex = /\s+/

export type ColumnId = 'done' | 'in-progress' | 'todo'

export interface IssueColumn {
  readonly description: string
  readonly id: ColumnId
  readonly issues: readonly GitHubIssue[]
  readonly title: string
}

const columnDefinitions: readonly Omit<IssueColumn, 'issues'>[] = [
  { description: 'Open issues without an assignee', id: 'todo', title: 'Todo' },
  {
    description: 'Open issues that someone is working on',
    id: 'in-progress',
    title: 'In Progress',
  },
  { description: 'Recently closed issues', id: 'done', title: 'Done' },
]

export const getColumnId = (issue: GitHubIssue): ColumnId => {
  if (issue.state === 'closed') return 'done'
  return issue.assignees.length > 0 ? 'in-progress' : 'todo'
}

const getSearchText = (issue: GitHubIssue): string =>
  [
    `#${issue.number}`,
    issue.title,
    issue.milestone,
    issue.author?.login ?? '',
    ...issue.labels.map((label) => label.name),
    ...issue.assignees.map((assignee) => assignee.login),
  ]
    .join('\n')
    .toLowerCase()

export const matchesFilter = (issue: GitHubIssue, filter: string): boolean => {
  const terms = filter.toLowerCase().split(whitespaceRegex).filter(Boolean)
  if (terms.length === 0) return true
  const text = getSearchText(issue)
  return terms.every((term) => text.includes(term))
}

const getTime = (value: string): number => {
  const time = Date.parse(value)
  return Number.isNaN(time) ? 0 : time
}

const compareIssues = (a: GitHubIssue, b: GitHubIssue): number => getTime(b.updatedAt) - getTime(a.updatedAt) || b.number - a.number

export const getColumns = (issues: readonly GitHubIssue[], filter = ''): readonly IssueColumn[] => {
  const grouped: Record<ColumnId, GitHubIssue[]> = {
    done: [],
    'in-progress': [],
    todo: [],
  }
  for (const issue of issues) {
    if (matchesFilter(issue, filter)) grouped[getColumnId(issue)].push(issue)
  }
  return columnDefinitions.map((definition) => ({
    ...definition,
    issues: grouped[definition.id].toSorted(compareIssues),
  }))
}
