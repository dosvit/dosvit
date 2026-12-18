import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

const projectRoot = resolve(fileURLToPath(new URL('.', import.meta.url)), '..')
const sensitiveEnvironmentName = /(?:SECRET|PASSWORD|COOKIE_ENCRYPTION_KEY)$/u

const read = (path: string): string =>
  readFileSync(resolve(projectRoot, path), 'utf8')

describe('committed authentication deployment secrets', () => {
  it.each([
    {
      overlay: 'infra/compose.authenticated.yaml',
      expected: [
        'DOSVIT_LOGTO_MANAGEMENT_CLIENT_SECRET',
        'DOSVIT_PUBLIC_LOGTO_APP_SECRET',
        'DOSVIT_PUBLIC_LOGTO_COOKIE_ENCRYPTION_KEY',
        'OAUTH2_PROXY_CLIENT_SECRET',
        'OAUTH2_PROXY_COOKIE_SECRET',
      ],
    },
    {
      overlay: 'infra/compose.preview.yaml',
      expected: [
        'DOSVIT_LOGTO_MANAGEMENT_CLIENT_SECRET',
        'DOSVIT_PUBLIC_LOGTO_APP_SECRET',
        'DOSVIT_PUBLIC_LOGTO_COOKIE_ENCRYPTION_KEY',
        'DOSVIT_LOGTO_ADMIN_APPLICATION_SECRET',
        'DOSVIT_TEST_HROMADA_ADMIN_PASSWORD',
        'DOSVIT_TEST_HROMADA_CITIZEN_PASSWORD',
        'OAUTH2_PROXY_CLIENT_SECRET',
        'OAUTH2_PROXY_COOKIE_SECRET',
      ],
    },
  ])(
    'keeps $overlay secret-bearing values operator-supplied',
    ({ overlay, expected }) => {
      const compose = read(overlay)
      const assignments = [...compose.matchAll(/^\s+([A-Z0-9_]+):\s+(.+)$/gmu)]
        .map((match) => ({ name: match[1] ?? '', value: match[2] ?? '' }))
        .filter(({ name }) => sensitiveEnvironmentName.test(name))

      expect(assignments.map(({ name }) => name)).toEqual(
        expect.arrayContaining(expected),
      )
      for (const { name, value } of assignments) {
        expect(value, `${name} must come from Compose interpolation`).toContain(
          '${',
        )
        expect(value, `${name} must fail when its input is missing`).toContain(
          ':?',
        )
      }
    },
  )

  it('keeps Kubernetes auth credentials in Secret references, never committed Secret manifests', () => {
    const baseDirectory = resolve(projectRoot, 'infra/k8s/base')
    const manifests = readdirSync(baseDirectory)
      .filter((name) => name.endsWith('.yaml'))
      .map((name) => readFileSync(resolve(baseDirectory, name), 'utf8'))
      .join('\n---\n')

    expect(manifests).not.toMatch(/^kind:\s*Secret\s*$/mu)

    const environmentDeclarations = [
      ...manifests.matchAll(/^\s*- name:\s+([A-Z0-9_]+)\s*$/gmu),
    ]
    const sensitiveDeclarations = environmentDeclarations.filter((match) => {
      const name = match[1] ?? ''
      return sensitiveEnvironmentName.test(name) || name === 'DB_URL'
    })
    expect(sensitiveDeclarations.length).toBeGreaterThan(0)

    for (const declaration of sensitiveDeclarations) {
      const declarationIndex = environmentDeclarations.indexOf(declaration)
      const start = declaration.index ?? 0
      const next =
        environmentDeclarations[declarationIndex + 1]?.index ?? manifests.length
      const block = manifests.slice(start, next)
      expect(
        block,
        `${declaration[1] ?? 'secret environment'} must use secretKeyRef`,
      ).toContain('secretKeyRef:')
      expect(block).not.toMatch(/^\s+value:\s+/mu)
    }
  })
})
