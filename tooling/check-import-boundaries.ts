import { resolve } from 'node:path'

type ImportRule = {
  readonly name: string
  readonly appliesTo: (workspacePath: string) => boolean
  readonly rejects: (specifier: string) => boolean
}

const workspaceRoot = resolve(import.meta.dir, '..')

const isNodeImport = (specifier: string): boolean =>
  specifier.startsWith('node:') ||
  specifier.startsWith('bun:') ||
  ['fs', 'path', 'crypto', 'http', 'https', 'net', 'tls'].includes(specifier)

const isServerInternalImport = (specifier: string): boolean =>
  /(?:^|\/)server(?:\/|$)/u.test(specifier)

const rules: readonly ImportRule[] = [
  {
    name: 'contracts stay browser-safe and implementation-free',
    appliesTo: (path) => path.startsWith('packages/contracts/src/'),
    rejects: (specifier) =>
      isNodeImport(specifier) ||
      specifier.startsWith('@dosvit/') ||
      specifier.startsWith('@orpc/server') ||
      specifier.startsWith('@orpc/client') ||
      specifier.startsWith('drizzle-orm') ||
      specifier === 'pg' ||
      specifier.startsWith('nuxt') ||
      specifier.startsWith('vue'),
  },
  {
    name: 'job event contracts stay transport and implementation independent',
    appliesTo: (path) => path.startsWith('packages/job-events/src/'),
    rejects: (specifier) =>
      isNodeImport(specifier) ||
      specifier.startsWith('@dosvit/') ||
      specifier.startsWith('inngest') ||
      specifier.startsWith('drizzle-orm') ||
      specifier === 'pg' ||
      specifier.startsWith('nuxt') ||
      specifier.startsWith('vue'),
  },
  {
    name: 'Nuxt applications cannot import server or database internals',
    appliesTo: (path) =>
      path.startsWith('apps/public-web/') || path.startsWith('apps/admin-web/'),
    rejects: (specifier) =>
      specifier.startsWith('@dosvit/database') ||
      specifier.startsWith('@dosvit/search-meilisearch') ||
      specifier.startsWith('@dosvit/storage') ||
      isServerInternalImport(specifier) ||
      specifier.startsWith('drizzle-orm') ||
      specifier === 'pg',
  },
  {
    name: 'shared Nuxt transport cannot import server or database internals',
    appliesTo: (path) => path.startsWith('packages/nuxt-orpc/src/'),
    rejects: (specifier) =>
      isNodeImport(specifier) ||
      specifier.startsWith('@dosvit/database') ||
      specifier.startsWith('@dosvit/storage') ||
      isServerInternalImport(specifier) ||
      specifier.startsWith('@orpc/server') ||
      specifier.startsWith('drizzle-orm') ||
      specifier === 'pg',
  },
  {
    name: 'feature browser surfaces cannot import server internals',
    appliesTo: (path) =>
      path.startsWith('features/') &&
      (path.includes('/runtime/') ||
        path.includes('/nuxt/') ||
        path.endsWith('/definition.ts')),
    rejects: (specifier) =>
      isNodeImport(specifier) ||
      specifier.startsWith('@dosvit/database') ||
      specifier.startsWith('@dosvit/search-meilisearch') ||
      isServerInternalImport(specifier) ||
      specifier.startsWith('@orpc/server') ||
      specifier.startsWith('drizzle-orm') ||
      specifier === 'pg',
  },
  {
    name: 'public host does not depend on Nuxt UI',
    appliesTo: (path) => path.startsWith('apps/public-web/'),
    rejects: (specifier) => specifier.startsWith('@nuxt/ui'),
  },
  {
    name: 'admin host does not import public component source',
    appliesTo: (path) => path.startsWith('apps/admin-web/'),
    rejects: (specifier) =>
      specifier.startsWith('@dosvit/ui-public') ||
      specifier.includes('public-web/app/components/ui'),
  },
]

const importPattern =
  /(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g

const violations: string[] = []
const sourceGlob = new Bun.Glob(
  '{apps,packages,features}/**/*.{ts,tsx,js,mjs,vue}',
)

for await (const path of sourceGlob.scan({
  cwd: workspaceRoot,
  dot: false,
  onlyFiles: true,
})) {
  if (
    path.includes('/node_modules/') ||
    path.includes('/.nuxt/') ||
    path.includes('/.output/')
  ) {
    continue
  }

  const source = await Bun.file(resolve(workspaceRoot, path)).text()
  for (const match of source.matchAll(importPattern)) {
    const specifier = match[1] ?? match[2]
    if (!specifier) {
      continue
    }

    for (const rule of rules) {
      if (rule.appliesTo(path) && rule.rejects(specifier)) {
        violations.push(`${path}: ${rule.name}: ${specifier}`)
      }
    }
  }
}

if (violations.length > 0) {
  console.error(violations.join('\n'))
  process.exitCode = 1
} else {
  console.log('Import boundaries are valid.')
}
