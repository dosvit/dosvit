import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs'
import { resolve } from 'node:path'

import {
  type ProductionDeploymentArtifacts,
  productionDeploymentArtifactNames,
} from './production-deployment-artifacts'

const expectedNames = new Set<string>(productionDeploymentArtifactNames)

const listArtifactNames = (outputDirectory: string): string[] =>
  existsSync(outputDirectory) ? readdirSync(outputDirectory).sort() : []

const unexpectedNames = (names: readonly string[]): string[] =>
  names.filter((name) => !expectedNames.has(name))

/** A generated overlay is an owned directory; unknown entries fail closed. */
export const writeProductionDeploymentArtifacts = (
  outputDirectory: string,
  artifacts: ProductionDeploymentArtifacts,
): void => {
  const unexpected = unexpectedNames(listArtifactNames(outputDirectory))
  if (unexpected.length > 0) {
    throw new Error(
      `Generated fleet directory contains unmanaged entries: ${unexpected.join(', ')}.`,
    )
  }

  mkdirSync(outputDirectory, { recursive: true })
  for (const [name, contents] of artifacts) {
    writeFileSync(resolve(outputDirectory, name), contents, 'utf8')
  }
}

export const checkProductionDeploymentArtifacts = (
  outputDirectory: string,
  artifacts: ProductionDeploymentArtifacts,
): readonly string[] => {
  const errors: string[] = []
  const actualNames = listArtifactNames(outputDirectory)
  const unexpected = unexpectedNames(actualNames)
  if (unexpected.length > 0) {
    errors.push(`Unmanaged generated entries: ${unexpected.join(', ')}.`)
  }

  for (const name of productionDeploymentArtifactNames) {
    const expected = artifacts.get(name)
    const path = resolve(outputDirectory, name)
    if (!expected) {
      errors.push(`Generator did not produce ${name}.`)
      continue
    }
    if (!existsSync(path)) {
      errors.push(`Generated artifact ${name} is missing.`)
      continue
    }
    if (readFileSync(path, 'utf8') !== expected) {
      errors.push(`Generated artifact ${name} is stale.`)
    }
  }

  return errors
}
