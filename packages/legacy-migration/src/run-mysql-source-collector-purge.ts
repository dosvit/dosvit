import { isAbsolute } from 'node:path'
import { purgeCollectorArtifact } from './mysql-source-collector/collector-artifact-purge'
import { LegacySourceCollectorError } from './mysql-source-collector/collector-error'

export type CollectorArtifactPurgeArguments = {
  readonly artifactPath: string
  readonly apply: boolean
  readonly confirmation?: string | undefined
}

const valueAfter = (arguments_: readonly string[], index: number): string => {
  const value = arguments_[index + 1]?.trim()
  if (!value || value.startsWith('--')) {
    throw new LegacySourceCollectorError(
      'MYSQL_COLLECTOR_PURGE_ARGUMENT_INVALID',
      'Collector purge argument is missing its value',
    )
  }
  return value
}

export const parseCollectorArtifactPurgeArguments = (
  arguments_: readonly string[],
): CollectorArtifactPurgeArguments => {
  let artifactPath: string | undefined
  let confirmation: string | undefined
  let apply = false
  for (let index = 0; index < arguments_.length; index += 1) {
    const argument = arguments_[index]
    if (argument === '--artifact-path') {
      artifactPath = valueAfter(arguments_, index)
      index += 1
      continue
    }
    if (argument === '--confirm') {
      confirmation = valueAfter(arguments_, index)
      index += 1
      continue
    }
    if (argument === '--apply') {
      apply = true
      continue
    }
    throw new LegacySourceCollectorError(
      'MYSQL_COLLECTOR_PURGE_ARGUMENT_INVALID',
      'Collector purge received an unsupported argument',
    )
  }
  if (!artifactPath || !isAbsolute(artifactPath)) {
    throw new LegacySourceCollectorError(
      'MYSQL_COLLECTOR_PURGE_PATH_INVALID',
      'Collector purge requires one absolute --artifact-path',
    )
  }
  if (!apply && confirmation !== undefined) {
    throw new LegacySourceCollectorError(
      'MYSQL_COLLECTOR_PURGE_CONFIRMATION_UNEXPECTED',
      'Collector purge confirmation is accepted only with --apply',
    )
  }
  return {
    artifactPath,
    apply,
    ...(confirmation === undefined ? {} : { confirmation }),
  }
}

const requiredEnvironment = (name: string): string => {
  const value = process.env[name]?.trim()
  if (!value) {
    throw new LegacySourceCollectorError(
      'MYSQL_COLLECTOR_ENV_REQUIRED',
      `Required source collector variable is missing: ${name}`,
    )
  }
  return value
}

const main = async (): Promise<void> => {
  const arguments_ = parseCollectorArtifactPurgeArguments(process.argv.slice(2))
  const report = await purgeCollectorArtifact({
    ...arguments_,
    keyPath: requiredEnvironment('DOSVIT_MYSQL_COLLECTOR_ENCRYPTION_KEY_PATH'),
  })
  console.info(JSON.stringify(report))
}

if (import.meta.main) {
  main().catch((error: unknown) => {
    const failure =
      error instanceof LegacySourceCollectorError
        ? { code: error.code, message: error.message }
        : {
            code: 'MYSQL_COLLECTOR_PURGE_FAILED',
            message: 'Collector artifact purge failed with a safe error',
          }
    console.error(JSON.stringify({ status: 'failed', ...failure }))
    process.exitCode = 1
  })
}
