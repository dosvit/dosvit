import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { validateContainerSupplyChain } from '../validate-container-supply-chain'
import { validateProductionDeploymentBaseline } from './validate-production-base'

const projectRoot = realpathSync(resolve(import.meta.dir, '../..'))

const run = (command: readonly string[], label: string): string => {
  const result = Bun.spawnSync({
    cmd: [...command],
    cwd: projectRoot,
    stdout: 'pipe',
    stderr: 'pipe',
  })
  const stdout = new TextDecoder().decode(result.stdout)
  const stderr = new TextDecoder().decode(result.stderr)
  if (result.exitCode !== 0) {
    throw new Error(`${label} failed: ${stderr.trim() || stdout.trim()}`)
  }
  return stdout
}

const count = (value: string, pattern: RegExp): number =>
  [...value.matchAll(pattern)].length

const validateRenderedFleet = (
  overlayDirectory: string,
  rendered: string,
): readonly string[] => {
  const errors: string[] = []
  for (const hostname of [
    'api.dosvit.example.com',
    'obrii.admin.dosvit.example.com',
    'obrii.dosvit.example.com',
    'veselka.admin.dosvit.example.com',
    'veselka.dosvit.example.com',
    'www.veselka.dosvit.example.com',
  ]) {
    if (!rendered.includes(`host: ${hostname}`)) {
      errors.push(`Rendered example fleet is missing ingress host ${hostname}.`)
    }
  }
  for (const placeholder of [
    'host: public.example.invalid',
    'host: admin.example.invalid',
    'host: api.example.invalid',
  ]) {
    if (rendered.includes(placeholder)) {
      errors.push(`Rendered fleet retained placeholder ${placeholder}.`)
    }
  }
  if (
    count(
      rendered,
      /^ {2}DOSVIT_PUBLIC_PUBLIC_ORIGIN: https:\/\/obrii\.dosvit\.example\.com$/gmu,
    ) !== 1 ||
    rendered.includes('NUXT_LOGTO_')
  ) {
    errors.push(
      'The public Nuxt release must use its validated DOSVIT authentication contract.',
    )
  }
  if (!rendered.includes('name: dosvit-oauth2-proxy')) {
    errors.push('The rendered admin ingress must target oauth2-proxy.')
  }
  if (
    !rendered.includes(
      '"veselka.admin.dosvit.example.com":"veselka.dosvit.example.com"',
    )
  ) {
    errors.push(
      'The rendered admin host must map back to its primary platform municipality hostname.',
    )
  }
  if (
    count(
      rendered,
      /^ {2}DOSVIT_LOGTO_API_RESOURCE: https:\/\/api\.dosvit\.example\.com$/gmu,
    ) !== 4
  ) {
    errors.push(
      'API, jobs, public web, and identity provisioning must use the generated Logto API resource.',
    )
  }

  const manifest = JSON.parse(
    readFileSync(join(overlayDirectory, 'fleet-manifest.json'), 'utf8'),
  ) as { readonly dns?: readonly unknown[] }
  if (manifest.dns?.length !== 7) {
    errors.push(
      'The example fleet manifest must contain all seven DNS records.',
    )
  }
  const policy = JSON.parse(
    readFileSync(join(overlayDirectory, 'logto-redirect-policy.json'), 'utf8'),
  ) as {
    readonly publicApplication?: { readonly redirectUris?: readonly string[] }
    readonly adminApplication?: { readonly redirectUris?: readonly string[] }
  }
  if (
    policy.publicApplication?.redirectUris?.length !== 3 ||
    policy.adminApplication?.redirectUris?.length !== 2
  ) {
    errors.push(
      'The example Logto policy must cover every public alias and admin hostname.',
    )
  }
  if (
    policy.adminApplication?.redirectUris?.some(
      (uri) => !uri.endsWith('/oauth2/callback'),
    )
  ) {
    errors.push('Every admin callback must terminate at oauth2-proxy.')
  }
  return errors
}

const validate = (): void => {
  const errors = validateProductionDeploymentBaseline({ projectRoot })
  errors.push(...validateContainerSupplyChain({ projectRoot }))
  run(['sh', 'infra/validate-compose.sh'], 'Docker Compose validation')

  const temporaryDirectory = mkdtempSync(
    join(realpathSync(tmpdir()), 'dosvit-fleet-overlay-'),
  )
  try {
    run(
      [
        'bun',
        'packages/database/src/generate-production-deployment-fleet.ts',
        '--input',
        'infra/k8s/fleet.example.json',
        '--output',
        temporaryDirectory,
      ],
      'Fleet overlay generation',
    )
    run(
      [
        'bun',
        'packages/database/src/generate-production-deployment-fleet.ts',
        '--input',
        'infra/k8s/fleet.example.json',
        '--output',
        temporaryDirectory,
        '--check',
      ],
      'Fleet overlay determinism check',
    )
    const rendered = run(
      ['kubectl', 'kustomize', temporaryDirectory],
      'Fleet Kustomize render',
    )
    errors.push(...validateRenderedFleet(temporaryDirectory, rendered))
  } finally {
    rmSync(temporaryDirectory, { recursive: true, force: true })
  }

  if (errors.length > 0) {
    for (const error of errors) console.error(`- ${error}`)
    process.exitCode = 1
    return
  }
  console.info(
    'Compose, container supply chain, Kubernetes base, and deterministic fleet overlay are structurally valid.',
  )
}

if (import.meta.main) validate()
