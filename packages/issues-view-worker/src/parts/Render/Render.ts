/* eslint-disable unicorn/max-nested-calls */
import { AriaRoles, mergeClassNames, VirtualDomElements } from '@lvce-editor/virtual-dom-worker'
import type { GitHubIssue, GitHubLabel, GitHubUser } from '../GitHub/GitHub.ts'
import type { Repository } from '../GitHubUrl/GitHubUrl.ts'
import * as EventHandlers from '../EventHandlers/EventHandlers.ts'
import { getRepositoryName, getRepositoryUrl } from '../GitHubUrl/GitHubUrl.ts'
import { getColumns, type IssueColumn } from '../IssueBoard/IssueBoard.ts'
import { getLabelClassName } from '../LabelColor/LabelColor.ts'
import { element, textNode, type Node } from '../VirtualDom/VirtualDom.ts'

export interface ViewError {
  readonly kind: string
  readonly message: string
}

export interface IssuesState {
  readonly error: ViewError | undefined
  readonly filter: string
  readonly issues: readonly GitHubIssue[]
  readonly loaded: boolean
  readonly loading: boolean
  readonly repository: Repository | undefined
  readonly repositoryInput: string
  readonly selectedIssueBody: Node | undefined
  readonly selectedIssueNumber: number | undefined
}

export const repositoryInputName = 'github-repository'
export const filterInputName = 'github-filter'
export const openRepositoryFormName = 'github-open-repository'
export const refreshButtonName = 'github-refresh'
export const closeIssueButtonName = 'github-issue-close'
export const issueCardPrefix = 'github-issue:'
export const issueOverlayName = 'github-issue-overlay'

const { A, Button, Div, Form, H1, H2, H3, Header, Img, Input, P, Section, Span } = VirtualDomElements
const dialogRole = 'dialog'
const listRole = 'list'
const listItemRole = 'listitem'
const imgRole = 'img'
const primaryButtonClass = mergeClassNames('GitHubButton', 'GitHubPrimaryButton')
const repositoryInputClass = mergeClassNames('GitHubInput', 'GitHubRepositoryInput')
const avatarFallbackClass = mergeClassNames('GitHubAvatar', 'GitHubAvatarFallback')
const openOnGitHubClass = mergeClassNames('GitHubButton', 'GitHubOpenOnGitHub')
const filterInputClass = mergeClassNames('GitHubInput', 'GitHubFilterInput')
const dateOptions: Intl.DateTimeFormatOptions = {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
  year: 'numeric',
}

const span = (className: string, value: string): Node => element(Span, { className }, [textNode(value)])

const formatComments = (count: number): string => (count === 1 ? '1 comment' : `${count} comments`)

const formatDate = (value: string): string => {
  const time = Date.parse(value)
  return Number.isNaN(time) ? '' : new Date(time).toLocaleDateString('en-US', dateOptions)
}

const getIssueStateKind = (issue: GitHubIssue): string => {
  if (issue.state === 'open') return 'Open'
  return issue.stateReason === 'not_planned' || issue.stateReason === 'duplicate' ? 'NotPlanned' : 'Closed'
}

const getIssueStateLabel = (issue: GitHubIssue): string => {
  if (issue.state === 'open') return 'Open'
  return issue.stateReason === 'not_planned' || issue.stateReason === 'duplicate' ? 'Closed as not planned' : 'Closed'
}

const renderIssueIcon = (issue: GitHubIssue): Node =>
  element(Span, {
    ariaLabel: getIssueStateLabel(issue),
    className: mergeClassNames('GitHubIssueIcon', `GitHubIssueIcon${getIssueStateKind(issue)}`),
    role: imgRole,
  })

const renderLabel = (label: GitHubLabel): Node => span(mergeClassNames('GitHubLabel', getLabelClassName(label.color)), label.name)

const renderAvatar = (user: GitHubUser): Node =>
  user.avatarUrl
    ? element(Img, {
        alt: user.login,
        className: 'GitHubAvatar',
        height: 20,
        src: user.avatarUrl,
        title: user.login,
        width: 20,
      })
    : span(avatarFallbackClass, user.login.slice(0, 1))

const renderIssueCard = (repository: Repository, issue: GitHubIssue): Node => {
  const footer: Node[] = []
  if (issue.assignees.length > 0) footer.push(element(Span, { className: 'GitHubIssueCardAssignees' }, issue.assignees.map(renderAvatar)))
  if (issue.comments > 0) footer.push(span('GitHubIssueCardComments', formatComments(issue.comments)))
  const children: Node[] = [
    element(Span, { className: 'GitHubIssueCardMeta' }, [
      renderIssueIcon(issue),
      span('GitHubIssueCardReference', `${repository.repo} #${issue.number}`),
    ]),
    span('GitHubIssueCardTitle', issue.title),
  ]
  if (issue.labels.length > 0) children.push(element(Span, { className: 'GitHubIssueCardLabels' }, issue.labels.map(renderLabel)))
  if (footer.length > 0) children.push(element(Span, { className: 'GitHubIssueCardFooter' }, footer))
  return element(Div, { className: 'GitHubIssueCardItem', role: listItemRole }, [
    element(
      Button,
      {
        ariaLabel: `${issue.title} #${issue.number}`,
        className: 'GitHubIssueCard',
        inputType: 'button',
        name: `${issueCardPrefix}${issue.number}`,
        onClick: EventHandlers.handleClick,
      },
      children,
    ),
  ])
}

const renderColumn = (repository: Repository, column: IssueColumn): Node =>
  element(
    Section,
    {
      ariaLabel: column.title,
      className: mergeClassNames('GitHubIssuesColumn', `GitHubIssuesColumn-${column.id}`),
      name: `github-column:${column.id}`,
    },
    [
      element(Header, { className: 'GitHubIssuesColumnHeader' }, [
        element(Span, { className: 'GitHubIssuesColumnDot' }),
        element(H2, { className: 'GitHubIssuesColumnTitle' }, [textNode(column.title)]),
        span('GitHubIssuesColumnCount', String(column.issues.length)),
        element(P, { className: 'GitHubIssuesColumnDescription' }, [textNode(column.description)]),
      ]),
      element(
        Div,
        { className: 'GitHubIssuesColumnItems', role: listRole },
        column.issues.length > 0 ? column.issues.map((issue) => renderIssueCard(repository, issue)) : [span('GitHubIssuesColumnEmpty', 'No issues')],
      ),
    ],
  )

const renderRepositoryForm = ({ repositoryInput }: IssuesState): Node =>
  element(
    Form,
    {
      className: 'GitHubRepositoryForm',
      name: openRepositoryFormName,
      onSubmit: EventHandlers.handleSubmit,
    },
    [
      element(Input, {
        ariaLabel: 'Repository',
        autocomplete: 'off',
        className: repositoryInputClass,
        inputType: 'text',
        name: repositoryInputName,
        onInput: EventHandlers.handleInput,
        placeholder: 'owner/repository',
        spellcheck: false,
        value: repositoryInput,
      }),
      element(Button, { className: primaryButtonClass, inputType: 'submit' }, [textNode('Open')]),
    ],
  )

const renderError = (error: ViewError): Node =>
  element(
    Div,
    {
      className: mergeClassNames('GitHubError', `GitHubError-${error.kind}`),
      role: AriaRoles.Alert,
    },
    [textNode(error.message)],
  )

const renderWelcome = (state: IssuesState): Node => {
  const children: Node[] = [
    element(H1, { className: 'GitHubWelcomeTitle' }, [textNode('GitHub Issues')]),
    element(P, { className: 'GitHubWelcomeDescription' }, [textNode('Open a public repository to see its issues as a project board.')]),
    renderRepositoryForm(state),
  ]
  const { error } = state
  if (error) children.push(renderError(error))
  return element(Div, { className: 'GitHubWelcome' }, children)
}

const renderToolbar = (state: IssuesState, repository: Repository): Node => {
  const { filter, loading } = state
  return element(Header, { className: 'GitHubIssuesToolbar' }, [
    element(Div, { className: 'GitHubIssuesHeading' }, [
      element(Span, { className: 'GitHubRepositoryIcon' }),
      element(H1, { className: 'GitHubIssuesTitle' }, [
        element(
          A,
          {
            className: 'GitHubRepositoryLink',
            href: `${getRepositoryUrl(repository)}/issues`,
            rel: 'noopener noreferrer',
            target: '_blank',
          },
          [textNode(getRepositoryName(repository))],
        ),
      ]),
    ]),
    element(Div, { className: 'GitHubIssuesActions' }, [
      element(Input, {
        ariaLabel: 'Filter issues',
        autocomplete: 'off',
        className: filterInputClass,
        inputType: 'search',
        name: filterInputName,
        onInput: EventHandlers.handleInput,
        placeholder: 'Filter by keyword, label or assignee',
        spellcheck: false,
        value: filter,
      }),
      element(
        Button,
        {
          className: 'GitHubButton',
          disabled: loading,
          inputType: 'button',
          name: refreshButtonName,
          onClick: EventHandlers.handleClick,
        },
        [textNode(loading ? 'Loading…' : 'Refresh')],
      ),
      renderRepositoryForm(state),
    ]),
  ])
}

const renderStatus = ({ error, loaded, loading }: IssuesState): Node => {
  if (error) return renderError(error)
  if (loading && !loaded) return element(Div, { className: 'GitHubStatus', role: AriaRoles.Status }, [textNode('Loading issues…')])
  return []
}

const renderSidebarSection = (title: string, children: readonly Node[]): Node =>
  element(Div, { className: 'GitHubIssueDialogSidebarSection' }, [
    element(H3, { className: 'GitHubIssueDialogSidebarTitle' }, [textNode(title)]),
    ...children,
  ])

const renderIssueDialog = (state: IssuesState, repository: Repository, issue: GitHubIssue): Node => {
  const opened = formatDate(issue.createdAt)
  const author = issue.author?.login ?? 'ghost'
  const openedOn = opened ? ` on ${opened}` : ''
  const meta = `${author} opened this issue${openedOn} · ${formatComments(issue.comments)}`
  const { selectedIssueBody } = state
  const body =
    selectedIssueBody ??
    (issue.body
      ? element(Div, { className: 'GitHubIssueBodyText' }, [textNode(issue.body)])
      : element(P, { className: 'GitHubIssueBodyEmpty' }, [textNode('No description provided.')]))
  const sidebar: Node[] = [
    renderSidebarSection(
      'Assignees',
      issue.assignees.length > 0
        ? issue.assignees.map((user) =>
            element(Div, { className: 'GitHubIssueDialogUser' }, [renderAvatar(user), span('GitHubIssueDialogUserName', user.login)]),
          )
        : [span('GitHubIssueDialogNone', 'No one assigned')],
    ),
    renderSidebarSection('Labels', [
      issue.labels.length > 0
        ? element(Div, { className: 'GitHubIssueCardLabels' }, issue.labels.map(renderLabel))
        : span('GitHubIssueDialogNone', 'None yet'),
    ]),
  ]
  if (issue.milestone) sidebar.push(renderSidebarSection('Milestone', [span('GitHubIssueDialogMilestone', issue.milestone)]))
  return element(
    Div,
    {
      className: 'GitHubIssueDialogOverlay',
      name: issueOverlayName,
      onClick: EventHandlers.handleClick,
      onKeyDown: EventHandlers.handleDialogKeyDown,
    },
    [
      element(
        Div,
        {
          ariaLabel: `${issue.title} #${issue.number}`,
          ariaModal: true,
          className: 'GitHubIssueDialog',
          role: dialogRole,
          tabIndex: -1,
        },
        [
          element(Header, { className: 'GitHubIssueDialogHeader' }, [
            element(H2, { className: 'GitHubIssueDialogTitle' }, [textNode(issue.title), span('GitHubIssueDialogNumber', ` #${issue.number}`)]),
            element(
              Button,
              {
                ariaLabel: 'Close',
                className: 'GitHubIssueDialogClose',
                inputType: 'button',
                name: closeIssueButtonName,
                onClick: EventHandlers.handleClick,
                title: 'Close',
              },
              [textNode('×')],
            ),
            element(Div, { className: 'GitHubIssueDialogMeta' }, [
              element(
                Span,
                {
                  className: mergeClassNames('GitHubStateBadge', `GitHubStateBadge${getIssueStateKind(issue)}`),
                },
                [textNode(getIssueStateLabel(issue))],
              ),
              span('GitHubIssueDialogMetaText', meta),
            ]),
          ]),
          element(Div, { className: 'GitHubIssueDialogContent' }, [
            element(Div, { className: 'GitHubIssueBody' }, [body]),
            element(Div, { className: 'GitHubIssueDialogSidebar' }, [
              ...sidebar,
              element(
                A,
                {
                  className: openOnGitHubClass,
                  href: issue.htmlUrl || `${getRepositoryUrl(repository)}/issues/${issue.number}`,
                  rel: 'noopener noreferrer',
                  target: '_blank',
                },
                [textNode('Open on GitHub')],
              ),
            ]),
          ]),
        ],
      ),
    ],
  )
}

export const getSelectedIssue = ({ issues, selectedIssueNumber }: IssuesState): GitHubIssue | undefined =>
  selectedIssueNumber === undefined ? undefined : issues.find((issue) => issue.number === selectedIssueNumber)

// Keep the root's only child stable: the host applies patches below the view
// root, so content that appears or disappears lives inside this wrapper.
const renderRoot = (children: readonly Node[]): Node =>
  element(Div, { className: 'GitHubIssuesView' }, [element(Div, { className: 'GitHubIssuesContent' }, children)])

export const render = (state: IssuesState): Node => {
  const { filter, issues, loaded, repository } = state
  if (!repository) return renderRoot([renderWelcome(state)])
  const children: Node[] = [renderToolbar(state, repository)]
  const status = renderStatus(state)
  if (status.length > 0) children.push(status)
  if (loaded)
    children.push(
      element(
        Div,
        { className: 'GitHubIssuesBoard' },
        getColumns(issues, filter).map((column) => renderColumn(repository, column)),
      ),
    )
  const selectedIssue = getSelectedIssue(state)
  if (selectedIssue) children.push(renderIssueDialog(state, repository, selectedIssue))
  return renderRoot(children)
}
