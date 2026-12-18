import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

const workspaceRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const sourceRoots = [
  resolve(workspaceRoot, 'apps/public-web/app'),
  resolve(workspaceRoot, 'apps/admin-web/app'),
  resolve(workspaceRoot, 'features'),
]

const collectSourceFiles = (directory: string): readonly string[] =>
  readdirSync(directory).flatMap((entry) => {
    if (['node_modules', '.nuxt', '.output', '.turbo'].includes(entry)) {
      return []
    }
    const path = resolve(directory, entry)
    if (statSync(path).isDirectory()) {
      return collectSourceFiles(path)
    }
    if (!/\.(?:ts|vue)$/u.test(path) || /\.(?:test|spec)\.ts$/u.test(path)) {
      return []
    }
    return [path]
  })

const sourceFiles = sourceRoots.flatMap(collectSourceFiles)
const readSource = (path: string): string => readFileSync(path, 'utf8')
const workspacePath = (path: string): string => relative(workspaceRoot, path)

describe('Vue-safe oRPC client boundaries', () => {
  it('materializes every direct Nuxt transport consumer or delegates to a materialized facade', () => {
    const unsafeConsumers = sourceFiles
      .filter((path) => readSource(path).includes('useDosvitContractClient'))
      .filter((path) => {
        const source = readSource(path)
        return !(
          source.includes('createVueSafeClientFacade(') ||
          /create[A-Z][A-Za-z0-9]+ClientFacade\s*\(/u.test(source)
        )
      })
      .map(workspacePath)

    expect(unsafeConsumers).toEqual([])
  })

  it('does not expose copied oRPC proxy procedures from an unmaterialized facade', () => {
    const unsafeFacades = sourceFiles
      .filter((path) => {
        if (!path.endsWith('client.ts')) {
          return false
        }
        const source = readSource(path)
        const exposesProxyMember =
          /:\s*(?:rpc|search|contractClient|source)\.[A-Za-z]/u.test(source) ||
          /=\s*useDosvitContractClient\(\)\.[A-Za-z][^\n;]*/u.test(source)

        return (
          exposesProxyMember && !source.includes('createVueSafeClientFacade(')
        )
      })
      .map(workspacePath)

    expect(unsafeFacades).toEqual([])
  })

  it('imports the runtime-independent materializer subpath', () => {
    const rootImports = sourceFiles
      .filter((path) => {
        const source = readSource(path)
        return (
          source.includes('createVueSafeClientFacade') &&
          /import\s*\{[^}]*createVueSafeClientFacade[^}]*\}\s*from\s*['"]@dosvit\/nuxt-orpc['"]/u.test(
            source,
          )
        )
      })
      .map(workspacePath)

    expect(rootImports).toEqual([])
  })
})
