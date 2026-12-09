import { access, cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import './build.ts'
import { root } from './root.ts'

const extensionId = 'builtin.issues-view'
const viewId = 'github.views.issues'
const serverRequire = createRequire(join(root, 'packages', 'server', 'package.json'))
const { exportStatic } = serverRequire('@lvce-editor/shared-process')

const readJson = async <T>(file: string): Promise<T> => JSON.parse(await readFile(file, 'utf8')) as T

const writeJson = async (file: string, value: unknown): Promise<void> => {
  await writeFile(file, JSON.stringify(value, null, 2) + '\n')
}

const assertFileExists = async (file: string): Promise<void> => {
  try {
    await access(file)
  } catch {
    throw new Error(`Expected static build file to exist: ${file}`)
  }
}

await cp(join(root, 'dist'), join(root, '.tmp', 'package'), {
  recursive: true,
  force: true,
})

process.env.PATH_PREFIX ??= '/issues-view-worker'

const { commitHash } = await exportStatic({
  extensionPath: 'packages/issues-view-worker',
  // Browser scenarios run from the Node harness, not the workbench test UI.
  testPath: '',
  root,
})

const commitDir = join(root, 'dist', commitHash)
const staticExtensionDir = join(commitDir, 'extensions', extensionId)
await cp(join(root, '.tmp', 'package'), staticExtensionDir, {
  recursive: true,
  force: true,
})
const manifest = await readJson<{ readonly browser: string }>(join(staticExtensionDir, 'extension.json'))
await assertFileExists(join(staticExtensionDir, manifest.browser))

// The standalone workbench must never activate a bundled chat extension.
for (const name of ['extensions.json', 'webExtensions.json']) {
  const file = join(commitDir, 'config', name)
  const entries = await readJson<readonly { readonly id: string }[]>(file)
  if (!entries.some((entry) => entry.id === extensionId)) {
    throw new Error(`Expected ${file} to include ${extensionId}`)
  }
  await writeJson(
    file,
    entries.filter((entry) => entry.id !== 'builtin.chat-view-2' && entry.id !== 'builtin.chat'),
  )
}

const html = await readFile(join(root, 'dist', 'index.html'), 'utf8')
// Select the issues view before activation; the host otherwise restores Explorer.
const configPattern = /(<script id="Config" type="application\/json">)([\s\S]*?)(<\/script>)/
const configMatch = configPattern.exec(html)
if (!configMatch) {
  throw new Error('Expected static HTML to contain the runtime Config script')
}
const config = JSON.parse(configMatch[2])
config.initialLayout = {
  ...config.initialLayout,
  sideBarView: viewId,
  sideBarVisible: true,
}
const githubHtml = html.replace(
  configPattern,
  (_, start: string, _content: string, end: string) => `${start}\n${JSON.stringify(config, null, 2)}\n${end}`,
)
// The generic export adds routes for extensions this workbench does not ship.
for (const route of ['board', 'boards', 'chat']) {
  await rm(join(root, 'dist', route), { force: true, recursive: true })
}
const githubPath = join(root, 'dist', 'github')
await mkdir(githubPath, { recursive: true })
await writeFile(join(githubPath, 'index.html'), githubHtml)
