import { activate as activateExtensionApi, executeCommand, registerCommand, registerView } from '@lvce-editor/api'
import { getGitHubPath, getUrl, isGitHubPath } from '../GitHubUrl/GitHubUrl.ts'
import { view, viewId } from '../IssuesView/IssuesView.ts'

const state = { activationPromise: undefined as Promise<void> | undefined }

type Execute = typeof executeCommand

const showFocusedView = async (execute: Execute): Promise<void> => {
  await execute('SideBar.show', viewId, true)
  await execute('Layout.enterSideBarFocusMode', 'primary', true)
}

export const showIssues = async (execute: Execute = executeCommand): Promise<void> => {
  try {
    const href = await execute('Layout.getHref')
    const url = typeof href === 'string' ? getUrl(href) : undefined
    if (url && (url.protocol === 'http:' || url.protocol === 'https:') && !isGitHubPath(url.pathname)) {
      const assetDir = await execute('Layout.getAssetDir')
      if (typeof assetDir === 'string') {
        await execute('Layout.setPathName', `${getGitHubPath(url.href, assetDir)}${url.search}`)
      }
    }
  } catch {
    // Older editor builds do not expose URL commands.
  }
  await showFocusedView(execute)
}

export const showIssuesForGitHubPath = async (execute: Execute = executeCommand): Promise<void> => {
  try {
    const href = await execute('Layout.getHref')
    const url = typeof href === 'string' ? getUrl(href) : undefined
    if (url && isGitHubPath(url.pathname)) await showFocusedView(execute)
  } catch {
    // The editor may not expose URL commands during activation.
  }
}

const activateMain = async (): Promise<void> => {
  await activateExtensionApi()
  registerView(view)
  registerCommand({ execute: () => showIssues(), id: 'github.showIssues' })
  await showIssuesForGitHubPath()
}

export const activate = (): Promise<void> => {
  state.activationPromise ||= activateMain()
  return state.activationPromise
}

export const deactivate = (): void => {}
