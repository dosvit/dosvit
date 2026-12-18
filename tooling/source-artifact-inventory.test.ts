import { readdirSync } from 'node:fs'
import { dirname, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

const workspaceRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const sourceRoots = [
  'apps',
  'features',
  'infra',
  'packages',
  'tooling',
] as const
const ignoredDirectories = new Set([
  '.nuxt',
  '.output',
  '.turbo',
  'dist',
  'node_modules',
])

const listEmittedJavaScript = (directory: string): readonly string[] =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory() && ignoredDirectories.has(entry.name)) {
      return []
    }

    const path = resolve(directory, entry.name)
    if (entry.isDirectory()) {
      return listEmittedJavaScript(path)
    }

    return entry.isFile() && entry.name.endsWith('.js')
      ? [relative(workspaceRoot, path).split(sep).join('/')]
      : []
  })

describe('source artifact inventory', () => {
  it('does not retain JavaScript emitted beside TypeScript or Vue sources', () => {
    const artifacts = sourceRoots.flatMap((directory) =>
      listEmittedJavaScript(resolve(workspaceRoot, directory)),
    )

    expect(artifacts).toEqual([])
  })
})
