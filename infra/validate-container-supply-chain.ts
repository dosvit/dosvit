import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { parse } from 'yaml'

type ValidationInput = {
  readonly projectRoot: string
  readonly workflow?: string
  readonly dockerfile?: string
  readonly gitleaksConfig?: string
  readonly gitleaksIgnore?: string
}

const targets = ['admin-web', 'api', 'jobs', 'public-web'] as const
const matrixImageReference = `local/dosvit-\${{ matrix.image }}:sha-\${{ github.sha }}`
const matrixTarget = `\${{ matrix.target }}`
const workflowImageReference = `\${{ env.IMAGE_REF }}`
const sourceEpochArgument = `SOURCE_DATE_EPOCH=\${{ steps.source.outputs.epoch }}`
const sourceEpochOutput = `\${{ steps.source.outputs.epoch }}`
const sourceEpochEnvironment = `ENV SOURCE_DATE_EPOCH=\${SOURCE_DATE_EPOCH}`
const githubEventName = `\${{ github.event_name }}`
const pullRequestBaseSha = `\${{ github.event.pull_request.base.sha }}`
const pushBeforeSha = `\${{ github.event.before }}`
const gitleaksLogOptions = `\${{ steps.secret-range.outputs.log_opts }}`
const pinnedBunImage =
  'oven/bun:1.3.14-alpine@sha256:5acc90a93e91ff07bf72aa90a7c9f0fa189765aec90b47bdbf2152d2196383c0'
// Alpine keeps only the newest patch of a package in its index, so these are
// floors the Dockerfile must honour, not exact versions it must pin.
const auditedBasePackageFloors = [
  ['libcrypto3', '3.5.7-r0'],
  ['libssl3', '3.5.7-r0'],
] as const
const pinnedGitleaksImage =
  'ghcr.io/gitleaks/gitleaks:v8.30.1@sha256:c00b6bd0aeb3071cbcb79009cb16a60dd9e0a7c60e2be9ab65d25e6bc8abbb7f'

const asRecord = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined

const records = (value: unknown): readonly Record<string, unknown>[] =>
  Array.isArray(value)
    ? value.flatMap((entry) => {
        const record = asRecord(entry)
        return record ? [record] : []
      })
    : []

const scalar = (value: unknown): string =>
  typeof value === 'string' ||
  typeof value === 'boolean' ||
  typeof value === 'number'
    ? String(value)
    : ''

const stepsFor = (
  job: Record<string, unknown>,
): readonly Record<string, unknown>[] => records(job.steps)

const stepById = (
  job: Record<string, unknown>,
  id: string,
): Record<string, unknown> | undefined =>
  stepsFor(job).find((step) => scalar(step.id) === id)

const stepUsing = (
  job: Record<string, unknown>,
  action: string,
): Record<string, unknown> | undefined =>
  stepsFor(job).find((step) => scalar(step.uses).startsWith(`${action}@`))

const inputOf = (
  step: Record<string, unknown> | undefined,
  name: string,
): string => scalar(asRecord(step?.with)?.[name])

const validateActionPins = (
  jobs: Record<string, unknown>,
  errors: string[],
): void => {
  for (const [jobName, rawJob] of Object.entries(jobs)) {
    const job = asRecord(rawJob)
    if (!job) continue
    for (const step of stepsFor(job)) {
      const action = scalar(step.uses)
      if (action && !/^[^@]+@[0-9a-f]{40}$/u.test(action)) {
        errors.push(`${jobName} action ${action} must use an exact commit SHA.`)
      }
    }
  }
}

const validateWorkflowBoundary = (
  document: Record<string, unknown> | undefined,
  jobs: Record<string, unknown>,
  errors: string[],
): void => {
  const permissions = asRecord(document?.permissions)
  if (
    !permissions ||
    Object.keys(permissions).join(',') !== 'contents' ||
    scalar(permissions.contents) !== 'read'
  ) {
    errors.push('CI must keep the workflow token at contents: read only.')
  }

  for (const [jobName, rawJob] of Object.entries(jobs)) {
    const job = asRecord(rawJob)
    if (!job) continue
    for (const step of stepsFor(job)) {
      const action = scalar(step.uses)
      const command = scalar(step.run)
      if (
        action.startsWith('docker/login-action@') ||
        /(?:^|\n)\s*docker\s+(?:login|push)\b/mu.test(command)
      ) {
        errors.push(
          `${jobName} must not authenticate to or mutate a container registry.`,
        )
      }
      if (
        action.startsWith('oven-sh/setup-bun@') &&
        inputOf(step, 'bun-version') !== '1.3.14'
      ) {
        errors.push(
          `${jobName} must use the repository's pinned Bun 1.3.14 toolchain.`,
        )
      }
    }
  }
}

const validateContainerJob = (
  job: Record<string, unknown> | undefined,
  errors: string[],
): void => {
  if (!job) {
    errors.push('CI is missing the container-supply-chain job.')
    return
  }

  if (scalar(job.needs) !== 'validate') {
    errors.push('Container CI must depend on the repository policy validator.')
  }

  const matrix = asRecord(asRecord(job.strategy)?.matrix)
  const actualTargets = records(matrix?.include)
    .map((entry) => scalar(entry.target))
    .sort()
  if (actualTargets.join(',') !== targets.join(',')) {
    errors.push(
      'Container CI must cover api, jobs, public-web, and admin-web exactly once.',
    )
  }

  const imageReference = scalar(asRecord(job.env)?.IMAGE_REF)
  if (imageReference !== matrixImageReference) {
    errors.push(
      'Container tags must be local, target-specific, and source-SHA immutable.',
    )
  }

  const build = stepById(job, 'build')
  if (!stepUsing(job, 'docker/setup-buildx-action')) {
    errors.push('Container CI must initialize the pinned Docker Buildx action.')
  }
  if (!scalar(build?.uses).startsWith('docker/build-push-action@')) {
    errors.push('Container CI must build with docker/build-push-action.')
  }
  for (const [name, expected] of [
    ['target', matrixTarget],
    ['load', 'true'],
    ['pull', 'true'],
    ['push', 'false'],
    ['tags', workflowImageReference],
  ] as const) {
    if (inputOf(build, name) !== expected) {
      errors.push(`Container build input ${name} must be ${expected}.`)
    }
  }
  const buildArguments = inputOf(build, 'build-args')
  const labels = inputOf(build, 'labels')
  if (!buildArguments.includes(sourceEpochArgument)) {
    errors.push('Container builds must use the source commit epoch.')
  }
  for (const label of ['created', 'revision', 'source', 'title', 'version']) {
    if (!labels.includes(`org.opencontainers.image.${label}=`)) {
      errors.push(`Container builds are missing the OCI ${label} label.`)
    }
  }

  const sourceEpochProof = stepById(job, 'verify-source-epoch')
  const sourceEpochProofEnvironment = asRecord(sourceEpochProof?.env)
  const sourceEpochProofCommand = scalar(sourceEpochProof?.run)
  if (
    scalar(sourceEpochProofEnvironment?.EXPECTED_SOURCE_EPOCH) !==
      sourceEpochOutput ||
    !sourceEpochProofCommand.includes('docker image inspect') ||
    !sourceEpochProofCommand.includes('SOURCE_DATE_EPOCH=') ||
    !sourceEpochProofCommand.includes('EXPECTED_SOURCE_EPOCH')
  ) {
    errors.push(
      'Container CI must verify that the built image embeds the source commit epoch.',
    )
  }

  const sbom = stepUsing(job, 'anchore/sbom-action')
  if (
    inputOf(sbom, 'format') !== 'cyclonedx-json' ||
    inputOf(sbom, 'syft-version') !== 'v1.50.0' ||
    inputOf(sbom, 'upload-artifact') !== 'false' ||
    inputOf(sbom, 'upload-release-assets') !== 'false'
  ) {
    errors.push(
      'SBOM generation must use pinned Syft and local CycloneDX output only.',
    )
  }

  const scan = stepUsing(job, 'anchore/scan-action')
  if (
    inputOf(scan, 'grype-version') !== 'v0.116.1' ||
    inputOf(scan, 'severity-cutoff') !== 'high' ||
    inputOf(scan, 'only-fixed') !== 'false' ||
    inputOf(scan, 'fail-build') !== 'true' ||
    inputOf(scan, 'vex') !== '' ||
    !inputOf(scan, 'sbom').includes('sbom.cdx.json')
  ) {
    errors.push(
      'Grype must fail on every HIGH/CRITICAL finding without fix-state filtering or suppression.',
    )
  }
}

const validateSecretJob = (
  job: Record<string, unknown> | undefined,
  errors: string[],
): void => {
  if (!job) {
    errors.push('CI is missing the secret-scan job.')
    return
  }
  const checkout = stepUsing(job, 'actions/checkout')
  if (inputOf(checkout, 'fetch-depth') !== '0') {
    errors.push('Secret scanning must fetch history for exact baseline ranges.')
  }
  const range = stepById(job, 'secret-range')
  const rangeEnvironment = asRecord(range?.env)
  const rangeCommand = scalar(range?.run)
  if (
    scalar(rangeEnvironment?.EVENT_NAME) !== githubEventName ||
    scalar(rangeEnvironment?.PULL_REQUEST_BASE_SHA) !== pullRequestBaseSha ||
    scalar(rangeEnvironment?.PUSH_BEFORE_SHA) !== pushBeforeSha ||
    !rangeCommand.includes('git cat-file -e') ||
    !rangeCommand.includes('GITHUB_OUTPUT') ||
    !rangeCommand.includes('GITHUB_SHA')
  ) {
    errors.push(
      'Secret scanning must derive an exact reviewed base-commit range and fail over to complete reachable history.',
    )
  }
  const scan = stepsFor(job).find((step) =>
    scalar(step.run).includes('gitleaks'),
  )
  const scanCommand = scalar(scan?.run)
  const scanEnvironment = asRecord(scan?.env)
  if (
    !scanCommand.includes(pinnedGitleaksImage) ||
    !scanCommand.includes('git .') ||
    !scanCommand.includes('--log-opts="$GITLEAKS_LOG_OPTS"') ||
    !scanCommand.includes('--redact=100') ||
    !scanCommand.includes('--config=/repo/.gitleaks.toml') ||
    scalar(scanEnvironment?.GITLEAKS_LOG_OPTS) !== gitleaksLogOptions
  ) {
    errors.push(
      'Secret scanning must use pinned, redacted Gitleaks on every commit since the exact reviewed baseline.',
    )
  }
}

const validateGitleaksPolicy = (
  config: string,
  ignore: string,
  errors: string[],
): void => {
  const expectedAllowlist = [
    "'''^02-low-complexity$'''",
    "'''^DOSVIT_S3_SECRET_KEY$'''",
    "'''^dosvit-appeals-notification-delivery-v1$'''",
    "'''^organization/scope$'''",
  ]
  if (!config.includes('useDefault = true')) {
    errors.push('Gitleaks must extend the maintained default detector set.')
  }
  if ((config.match(/^\s*paths\s*=/gmu)?.length ?? 0) !== 0) {
    errors.push(
      'Gitleaks path allowlists are forbidden; reviewed commit ranges baseline historical findings without hiding new files.',
    )
  }
  if (expectedAllowlist.some((entry) => !config.includes(entry))) {
    errors.push(
      'Gitleaks non-secret identifier exceptions changed without policy review.',
    )
  }

  let rationale = ''
  for (const [index, rawLine] of ignore.split(/\r?\n/u).entries()) {
    const line = rawLine.trim()
    if (!line) continue
    if (line.startsWith('#')) {
      rationale = line
      continue
    }
    if (!/^[0-9a-f]{40}:.+:[a-z0-9][a-z0-9-]*:[1-9][0-9]*$/u.test(line)) {
      errors.push(
        `.gitleaksignore line ${index + 1} is not an exact Git finding fingerprint.`,
      )
    }
    if (
      !/^# owner=\S+ expires=\d{4}-\d{2}-\d{2} reason=.{8,}$/u.test(rationale)
    ) {
      errors.push(
        `.gitleaksignore line ${index + 1} lacks owner, expiry, and rationale.`,
      )
    }
    rationale = ''
  }
}

export const validateContainerSupplyChain = (
  input: ValidationInput,
): string[] => {
  const read = (path: string): string =>
    readFileSync(resolve(input.projectRoot, path), 'utf8')
  const workflow = input.workflow ?? read('.github/workflows/ci.yml')
  const document = asRecord(parse(workflow))
  const jobs = asRecord(document?.jobs) ?? {}
  const errors: string[] = []

  validateActionPins(jobs, errors)
  validateWorkflowBoundary(document, jobs, errors)
  validateContainerJob(asRecord(jobs['container-supply-chain']), errors)
  validateSecretJob(asRecord(jobs['secret-scan']), errors)
  validateGitleaksPolicy(
    input.gitleaksConfig ?? read('.gitleaks.toml'),
    input.gitleaksIgnore ?? read('.gitleaksignore'),
    errors,
  )

  const dockerfile = input.dockerfile ?? read('Dockerfile')
  if (!dockerfile.includes(`ARG BUN_IMAGE=${pinnedBunImage}`)) {
    errors.push(
      'The production Dockerfile Bun base must be pinned by version and digest.',
    )
  }
  for (const [packageName, auditedFix] of auditedBasePackageFloors) {
    if (!dockerfile.includes(`'${packageName}>=${auditedFix}'`)) {
      errors.push(
        `The production Bun base must install ${packageName} at or above the audited ${auditedFix} fix.`,
      )
    }
  }
  const sourceCopies = dockerfile.match(/^COPY \. \.$/gmu)?.length ?? 0
  const permissionNormalizations =
    dockerfile.match(/chmod -R a\+rX \./gu)?.length ?? 0
  if (sourceCopies === 0 || permissionNormalizations < sourceCopies) {
    errors.push(
      'Every workspace copy in the production Dockerfile must normalize file permissions so images do not inherit the host umask.',
    )
  }
  if (/^FROM\s+oven\/bun:/mu.test(dockerfile)) {
    errors.push(
      'Production stages must consume the digest-pinned BUN_IMAGE argument.',
    )
  }
  const normalizedSourceEpochUses =
    dockerfile.match(/touch -d "@\$\{SOURCE_DATE_EPOCH\}"/gu)?.length ?? 0
  if (
    !dockerfile.includes('ARG SOURCE_DATE_EPOCH=0') ||
    !dockerfile.includes(sourceEpochEnvironment) ||
    normalizedSourceEpochUses < 6
  ) {
    errors.push(
      'The production Dockerfile must validate, embed, and apply SOURCE_DATE_EPOCH to every final application artifact.',
    )
  }
  for (const target of ['public-web', 'admin-web'] as const) {
    const buildStageStart = dockerfile.indexOf(
      `FROM workspace AS ${target}-build`,
    )
    const buildStageEnd = dockerfile.indexOf('\nFROM ', buildStageStart + 1)
    const buildStage = dockerfile.slice(
      buildStageStart,
      buildStageEnd === -1 ? undefined : buildStageEnd,
    )
    if (buildStageStart === -1 || !buildStage.includes('NITRO_PRESET=bun')) {
      errors.push(
        `${target} must build with Nitro's Bun preset so its runtime dependency graph is Bun-resolvable.`,
      )
    }

    const stageStart = dockerfile.indexOf(`FROM bun-base AS ${target}`)
    const nextStage = dockerfile.indexOf('\nFROM ', stageStart + 1)
    const stage = dockerfile.slice(
      stageStart,
      nextStage === -1 ? undefined : nextStage,
    )
    if (
      stageStart === -1 ||
      stage.includes('apk add --no-cache nodejs') ||
      !stage.includes('CMD ["bun", "server/index.mjs"]')
    ) {
      errors.push(
        `${target} must run its generated Nitro artifact with Bun and must not add the vulnerable Alpine Node.js/SQLite closure.`,
      )
    }
  }
  return errors
}

if (import.meta.main) {
  const projectRoot = resolve(import.meta.dir, '..')
  const errors = validateContainerSupplyChain({ projectRoot })
  if (errors.length > 0) {
    for (const error of errors) console.error(`- ${error}`)
    process.exitCode = 1
  } else {
    console.info(
      'Container build, SBOM, vulnerability, and secret-scanning policy is valid.',
    )
  }
}
