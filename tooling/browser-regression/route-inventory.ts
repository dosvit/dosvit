import { readdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

import { adminFeatureRegistry } from '../../apps/admin-web/app/platform/features'
import { publicFeatureRegistry } from '../../apps/public-web/app/platform/features'

import type { BrowserSurface } from './environment'

const workspaceRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const featuresRoot = resolve(workspaceRoot, 'features')

export type BrowserRouteInventoryEntry = {
  readonly featureKey: string
  readonly path: string
  readonly surface: BrowserSurface
}

const registeredBasePaths: Readonly<
  Record<BrowserSurface, ReadonlyMap<string, string>>
> = {
  public: new Map(
    [...publicFeatureRegistry.values()].map((feature) => [
      feature.key,
      feature.publicPath,
    ]),
  ),
  admin: new Map(
    [...adminFeatureRegistry.values()].map((feature) => [
      feature.key,
      feature.adminPath,
    ]),
  ),
}

const resolvePathExpression = (
  expression: ts.Expression,
  sourceFile: ts.SourceFile,
  basePath: string | undefined,
): string => {
  if (ts.isStringLiteralLike(expression)) {
    return expression.text
  }

  if (
    ts.isIdentifier(expression) ||
    ts.isPropertyAccessExpression(expression)
  ) {
    if (basePath) {
      return basePath
    }

    throw new Error(
      `Route ${expression.getText(sourceFile)} has no registered feature base path.`,
    )
  }

  if (!ts.isTemplateExpression(expression)) {
    throw new Error(
      `Unsupported Nuxt route expression: ${expression.getText(sourceFile)}`,
    )
  }

  let path = expression.head.text
  for (const span of expression.templateSpans) {
    const routeReference = span.expression.getText(sourceFile)
    if (!basePath) {
      throw new Error(
        `Route template ${routeReference} has no registered feature base path.`,
      )
    }
    path += `${basePath}${span.literal.text}`
  }

  return path
}

const resolvePathExpressions = (
  expression: ts.Expression,
  sourceFile: ts.SourceFile,
  basePath: string | undefined,
): readonly string[] => {
  if (!ts.isArrayLiteralExpression(expression)) {
    return [resolvePathExpression(expression, sourceFile, basePath)]
  }

  return expression.elements.map((element) => {
    if (ts.isSpreadElement(element)) {
      throw new Error(
        `Unsupported spread in Nuxt route aliases: ${element.getText(sourceFile)}`,
      )
    }
    return resolvePathExpression(element, sourceFile, basePath)
  })
}

const collectFeatureRoutes = (
  featureKey: string,
  surface: BrowserSurface,
): readonly BrowserRouteInventoryEntry[] => {
  const filename = resolve(featuresRoot, featureKey, 'nuxt', `${surface}.ts`)
  let source: string
  try {
    source = readFileSync(filename, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return []
    }
    throw error
  }

  const sourceFile = ts.createSourceFile(
    filename,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  )
  const basePath = registeredBasePaths[surface].get(featureKey)
  const routes: BrowserRouteInventoryEntry[] = []

  const visit = (node: ts.Node): void => {
    if (ts.isPropertyAssignment(node)) {
      const propertyName = node.name.getText(sourceFile)
      if (propertyName === 'path' || propertyName === 'alias') {
        for (const path of resolvePathExpressions(
          node.initializer,
          sourceFile,
          basePath,
        )) {
          routes.push({ featureKey, path, surface })
        }
      }
    }
    ts.forEachChild(node, visit)
  }

  visit(sourceFile)
  return routes
}

export const collectNuxtRouteInventory = (
  surface: BrowserSurface,
): readonly BrowserRouteInventoryEntry[] =>
  readdirSync(featuresRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((entry) => collectFeatureRoutes(entry.name, surface))
    .sort((left, right) => left.path.localeCompare(right.path, 'en'))
