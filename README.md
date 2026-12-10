# Issues View Worker

Independent GitHub issues board worker for [LVCE Editor](https://github.com/lvce-editor/lvce-editor). It renders a repository's GitHub issues as a GitHub Projects style board with virtual DOM. It is completely separate from [board-view-worker](https://github.com/lvce-editor/board-view-worker) and does not import or activate it.

- `packages/issues-view-worker`: worker source, extension manifest, styles and unit tests.
- `packages/build`: bundle/package scripts, static export and browser tests.
- `packages/server`: LVCE development workbench.

## Usage

Open `/github#owner/repository`, for example `https://lvce-editor.github.io/issues-view-worker/github/#lvce-editor/lvce-editor`. A bare repository name such as `/github#lvce-editor` uses the `lvce-editor` organization. `/github#owner/repository/issues/123` opens a single issue. Without a hash the view restores the last repository or shows a repository picker. The command `GitHub: Show Issues` opens the view from any workbench page.

Issues are grouped into columns:

- **Todo**: open issues without an assignee.
- **In Progress**: open issues with at least one assignee.
- **Done**: the 30 most recently closed issues.

Cards show the issue state, number, title, labels in their GitHub colors, assignee avatars and comment counts. The filter matches numbers, titles, labels, assignees, authors and milestones. Selecting a card opens its Markdown description, assignees, labels, milestone and a link to GitHub.

The worker uses the public GitHub REST API without authentication. Up to 300 open issues are loaded, and pull requests are excluded. Unauthenticated requests are limited to 60 per hour per IP address. A rate-limit error shows when the limit resets. Private repositories are not supported yet.

## Development

Use Node from `.nvmrc`, then `npm ci`. Run `npm test`, `npm run type-check`, `npm run lint`, `npm run knip` and `npm run build`. Install Chromium with `npm run install:chromium --workspace=@lvce-editor/issues-view-build`, then run `npm run e2e:headless`. Browser tests mock only `api.github.com` and avatar requests; the real static workbench loads the worker and renders its DOM. `npm run dev` starts a workbench with only this extension installed.

The repository name intentionally does not start with `github`: LVCE treats any path starting with `/github` as a GitHub workspace, so the hosted prefix must not use it.

## Releases

GitHub Pages deploys the static workbench from `main` at `https://lvce-editor.github.io/issues-view-worker/`. The deployment runs only after the Linux, macOS and Windows CI matrix succeeds.

Tag merged main with `vMAJOR.MINOR.PATCH`. The release workflow creates a draft prerelease and validates the matrix. It then attaches `issues-view-worker-vMAJOR.MINOR.PATCH.tar.br` and publishes `@lvce-editor/issues-view-worker` to npm. Publishing requires the repository secret `NPM_TOKEN` with publish access to the `@lvce-editor` scope.
