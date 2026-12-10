import { defineConfig } from 'eslint/config'
import * as config from '@lvce-editor/eslint-config'

export default defineConfig([
  ...config.default,
  ...config.recommendedVirtualDom,
  ...config.recommendedRegex,
  ...config.recommendedTsconfig,
  ...config.recommendedActions,
  {
    files: ['.github/workflows/release.yml'],
    rules: { 'github-actions/no-e2e-in-release': 'off' },
  },
  {
    rules: {
      '@typescript-eslint/no-deprecated': 'off',
      'github-actions/action-versions': 'off',
      'github-actions/ci-versions': 'off',
      'sonarjs/void-use': 'off',
    },
  },
  {
    // The view instance owns a mutable state snapshot that changes between awaits.
    files: ['packages/issues-view-worker/src/parts/IssuesView/IssuesView.ts', 'packages/issues-view-worker/src/parts/Main/Main.ts'],
    rules: {
      'virtual-dom/prefer-state-destructuring': 'off',
    },
  },
  {
    files: ['**/test/**/*.ts'],
    rules: {
      'virtual-dom/no-object-attribute-values': 'off',
      'virtual-dom/prefer-merge-class-names': 'off',
      'virtual-dom/prefer-state-destructuring': 'off',
    },
  },
])
