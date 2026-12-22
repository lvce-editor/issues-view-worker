import { expect, test } from '@jest/globals'
import { getGitHubPath, getRepositoryHash, isGitHubPath, parseRepositoryHash, parseRepositoryInput } from '../src/parts/GitHubUrl/GitHubUrl.ts'

const repository = { owner: 'lvce-editor', repo: 'lvce-editor' }

test('detects the github route under a path prefix', () => {
  expect(isGitHubPath('/github')).toBe(true)
  expect(isGitHubPath('/issues-view-worker/github/')).toBe(true)
  expect(isGitHubPath('/github-issues')).toBe(false)
  expect(isGitHubPath('/issues-view-worker/')).toBe(false)
})

test('builds the github route from the asset directory', () => {
  expect(getGitHubPath('https://lvce-editor.github.io/issues-view-worker/', '/issues-view-worker/b62a4d3')).toBe('/issues-view-worker/github')
  expect(getGitHubPath('http://localhost:3000/', '/b62a4d3')).toBe('/github')
})

test('parses repository input forms', () => {
  expect(parseRepositoryInput(' lvce-editor/lvce-editor ')).toStrictEqual(repository)
  expect(parseRepositoryInput('lvce-editor')).toStrictEqual(repository)
  expect(parseRepositoryInput('https://github.com/lvce-editor/lvce-editor.git')).toStrictEqual(repository)
  expect(parseRepositoryInput('https://github.com/lvce-editor/lvce-editor/issues/1')).toStrictEqual(repository)
  expect(parseRepositoryInput('')).toBeUndefined()
  expect(parseRepositoryInput('not a repository')).toBeUndefined()
  expect(parseRepositoryInput('a/b/c')).toBeUndefined()
  expect(parseRepositoryInput('-owner/repo')).toBeUndefined()
  expect(parseRepositoryInput('owner/..')).toBeUndefined()
  expect(parseRepositoryInput('https://gitlab.com/a/b')).toBeUndefined()
  // eslint-disable-next-line unicorn/prefer-https -- insecure URLs are rejected
  expect(parseRepositoryInput('http://github.com/a/b')).toBeUndefined()
})

test('formats repository and issue hashes', () => {
  expect(getRepositoryHash(repository)).toBe('#lvce-editor/lvce-editor')
  expect(getRepositoryHash(repository, 12)).toBe('#lvce-editor/lvce-editor/issues/12')
})

test('parses repository hashes on the github route', () => {
  const base = 'https://lvce-editor.github.io/issues-view-worker/github/'
  expect(parseRepositoryHash(`${base}#lvce-editor/lvce-editor`)).toStrictEqual({
    repository,
    type: 'repository',
  })
  expect(parseRepositoryHash(`${base}#lvce-editor`)).toStrictEqual({
    repository,
    type: 'repository',
  })
  expect(parseRepositoryHash(`${base}#lvce-editor/lvce-editor/issues/42`)).toStrictEqual({ issueNumber: 42, repository, type: 'repository' })
  expect(parseRepositoryHash(`${base}#lvce-editor/issues/42`)).toStrictEqual({
    issueNumber: 42,
    repository,
    type: 'repository',
  })
  expect(parseRepositoryHash(base)).toStrictEqual({ type: 'none' })
  expect(parseRepositoryHash(`${base}#`)).toStrictEqual({ type: 'none' })
  expect(parseRepositoryHash('https://lvce-editor.github.io/x/#lvce-editor/a')).toStrictEqual({ type: 'none' })
  expect(parseRepositoryHash(`${base}#a/b/issues/0`)).toStrictEqual({
    type: 'invalid',
  })
  expect(parseRepositoryHash(`${base}#a//b`)).toStrictEqual({ type: 'invalid' })
  expect(parseRepositoryHash(`${base}#%E0%A4%A`)).toStrictEqual({ type: 'invalid' })
  expect(parseRepositoryHash('not a url')).toStrictEqual({ type: 'none' })
})
