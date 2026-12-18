import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { validateContainerSupplyChain } from './validate-container-supply-chain'

const projectRoot = resolve(fileURLToPath(new URL('.', import.meta.url)), '..')
const workflow = readFileSync(
  resolve(projectRoot, '.github/workflows/ci.yml'),
  'utf8',
)
const dockerfile = readFileSync(resolve(projectRoot, 'Dockerfile'), 'utf8')
const gitleaksConfig = readFileSync(
  resolve(projectRoot, '.gitleaks.toml'),
  'utf8',
)
const gitleaksIgnore = readFileSync(
  resolve(projectRoot, '.gitleaksignore'),
  'utf8',
)

const validate = (
  overrides: {
    readonly workflow?: string
    readonly dockerfile?: string
    readonly gitleaksConfig?: string
    readonly gitleaksIgnore?: string
  } = {},
): readonly string[] =>
  validateContainerSupplyChain({
    projectRoot,
    workflow: overrides.workflow ?? workflow,
    dockerfile: overrides.dockerfile ?? dockerfile,
    gitleaksConfig: overrides.gitleaksConfig ?? gitleaksConfig,
    gitleaksIgnore: overrides.gitleaksIgnore ?? gitleaksIgnore,
  })

describe('container supply-chain policy', () => {
  it('covers every production target without publishing images', () => {
    expect(validate()).toEqual([])
  })

  it('rejects a missing image target and a mutable action reference', () => {
    const changed = workflow
      .replace('          - target: jobs\n            image: jobs\n', '')
      .replace(
        'docker/build-push-action@10e90e3645eae34f1e60eeb005ba3a3d33f178e8',
        'docker/build-push-action@v6',
      )

    expect(validate({ workflow: changed })).toEqual(
      expect.arrayContaining([
        expect.stringContaining('cover api, jobs, public-web, and admin-web'),
        expect.stringContaining('exact commit SHA'),
      ]),
    )
  })

  it('rejects registry authentication and publishing', () => {
    const changed = workflow.replace(
      '      - name: Derive deterministic source metadata',
      '      - name: Authenticate to a registry\n        uses: docker/login-action@0123456789abcdef0123456789abcdef01234567\n\n      - name: Derive deterministic source metadata',
    )

    expect(validate({ workflow: changed })).toContain(
      'container-supply-chain must not authenticate to or mutate a container registry.',
    )
  })

  it('rejects a vulnerability policy that hides unfixed findings', () => {
    const changed = workflow.replace(
      '          only-fixed: false',
      '          only-fixed: true',
    )

    expect(validate({ workflow: changed })).toContain(
      'Grype must fail on every HIGH/CRITICAL finding without fix-state filtering or suppression.',
    )
  })

  it('requires an exact reviewed Git baseline without path exclusions', () => {
    const changedWorkflow = workflow.replace(
      '            --log-opts="$GITLEAKS_LOG_OPTS" \\\n',
      '',
    )
    const changedConfig = `${gitleaksConfig}\n[[allowlists]]\n  paths = ['''^legacy/''']\n`

    expect(
      validate({
        workflow: changedWorkflow,
        gitleaksConfig: changedConfig,
      }),
    ).toEqual(
      expect.arrayContaining([
        expect.stringContaining('exact reviewed baseline'),
        expect.stringContaining('path allowlists are forbidden'),
      ]),
    )
  })

  it('requires exact, accountable secret exceptions', () => {
    const changed = `${gitleaksIgnore}\nlegacy/**\n`

    expect(validate({ gitleaksIgnore: changed })).toEqual(
      expect.arrayContaining([
        expect.stringContaining('not an exact Git finding fingerprint'),
        expect.stringContaining('lacks owner, expiry, and rationale'),
      ]),
    )
  })

  it('rejects an unpinned production base image', () => {
    const changed = dockerfile.replace(
      /oven\/bun:1\.3\.14-alpine@sha256:[0-9a-f]{64}/u,
      'oven/bun:1.3.14-alpine',
    )

    expect(validate({ dockerfile: changed })).toContain(
      'The production Dockerfile Bun base must be pinned by version and digest.',
    )
  })

  it('rejects removal of an audited base-package security floor', () => {
    const changed = dockerfile.replace("'libssl3>=3.5.7-r0'", 'libssl3')

    expect(validate({ dockerfile: changed })).toContain(
      'The production Bun base must install libssl3 at or above the audited 3.5.7-r0 fix.',
    )
  })

  it('rejects a workspace copy that keeps host file permissions', () => {
    const changed = dockerfile.replace(' \\\n    && chmod -R a+rX .', '')

    expect(validate({ dockerfile: changed })).toContain(
      'Every workspace copy in the production Dockerfile must normalize file permissions so images do not inherit the host umask.',
    )
  })

  it('requires source-epoch normalization and the minimal Bun web runtime', () => {
    const changed = dockerfile
      .replace(`ENV SOURCE_DATE_EPOCH=\${SOURCE_DATE_EPOCH}`, '')
      .replace('    NITRO_PRESET=bun \\\n', '')
      .replace(
        'CMD ["bun", "server/index.mjs"]',
        'CMD ["node", "server/index.mjs"]',
      )

    expect(validate({ dockerfile: changed })).toEqual(
      expect.arrayContaining([
        expect.stringContaining('apply SOURCE_DATE_EPOCH'),
        expect.stringContaining("build with Nitro's Bun preset"),
        expect.stringContaining(
          'must run its generated Nitro artifact with Bun',
        ),
      ]),
    )
  })
})
