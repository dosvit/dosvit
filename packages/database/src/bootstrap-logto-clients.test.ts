import { describe, expect, it } from 'vitest'

import {
  applyLogtoClientBootstrap,
  desiredLogtoClients,
  LogtoClientBootstrapError,
} from './bootstrap-logto-clients'

const environment = {
  DOSVIT_LOGTO_MANAGEMENT_CLIENT_ID: 'management0000000001',
  DOSVIT_LOGTO_MANAGEMENT_CLIENT_SECRET: 'management-secret-0123456789',
  DOSVIT_LOGTO_PUBLIC_APPLICATION_ID: 'public00000000000001',
  DOSVIT_PUBLIC_LOGTO_APP_SECRET: 'public-secret-0123456789',
  DOSVIT_LOGTO_PUBLIC_REDIRECT_URIS:
    'https://hromada.example.org/auth/callback',
  DOSVIT_LOGTO_PUBLIC_POST_LOGOUT_REDIRECT_URIS: 'https://hromada.example.org',
  DOSVIT_LOGTO_ADMIN_APPLICATION_ID: 'admin000000000000001',
  DOSVIT_LOGTO_ADMIN_APPLICATION_SECRET: 'admin-secret-0123456789',
  DOSVIT_LOGTO_ADMIN_REDIRECT_URIS:
    'https://admin.hromada.example.org/oauth2/callback',
  DOSVIT_LOGTO_ADMIN_POST_LOGOUT_REDIRECT_URIS:
    'https://admin.hromada.example.org',
  DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID: 'system00000000000001',
}

type Row = Record<string, unknown>

/**
 * Enough of the Logto schema to exercise the bootstrap's convergence logic:
 * rows keyed the way the real tables are, routed by the statement text.
 */
class FakeLogtoDatabase {
  readonly applications = new Map<string, Row>()
  readonly applicationSecrets = new Map<string, string>()
  readonly applicationRoles = new Set<string>()
  readonly organizations = new Map<string, Row>()
  readonly roles: Row[] = [
    {
      id: 'management-role',
      tenant_id: 'default',
      type: 'MachineToMachine',
      name: 'Logto Management API access',
    },
  ]
  readonly statements: string[] = []

  async query(
    input: string | { readonly text: string; readonly values?: unknown[] },
  ): Promise<{ readonly rows: readonly Row[]; readonly rowCount: number }> {
    const text = (typeof input === 'string' ? input : input.text).trim()
    const values = typeof input === 'string' ? [] : (input.values ?? [])
    this.statements.push(text.split(/\s+/u).slice(0, 3).join(' '))
    const rows = (result: Row[]): { rows: Row[]; rowCount: number } => ({
      rows: result,
      rowCount: result.length,
    })

    if (/^(begin|commit|rollback)$/u.test(text) || text.includes('pg_advisory'))
      return rows([])
    if (text.startsWith('select id from roles'))
      return rows(this.roles.filter((role) => role.name === values[1]))
    if (text.startsWith('select distinct roles.id')) return rows([])
    if (text.includes('from applications where'))
      return rows(
        [this.applications.get(String(values[1]))].filter(Boolean) as Row[],
      )
    if (text.startsWith('insert into applications (')) {
      const [, id, name, secret, description, type, oidc, custom, data] = values
      this.applications.set(String(id), {
        type,
        name,
        secret,
        description,
        oidc_client_metadata: JSON.parse(String(oidc)),
        custom_client_metadata: JSON.parse(String(custom)),
        custom_data: JSON.parse(String(data)),
      })
      return rows([{}])
    }
    if (text.startsWith('update applications')) {
      const [, id, name, secret, description, oidc, custom, data] = values
      const current = this.applications.get(String(id))
      if (!current) throw new Error('update without row')
      this.applications.set(String(id), {
        ...current,
        name,
        secret,
        description,
        oidc_client_metadata: JSON.parse(String(oidc)),
        custom_client_metadata: {
          ...(current.custom_client_metadata as Row),
          ...JSON.parse(String(custom)),
        },
        custom_data: {
          ...(current.custom_data as Row),
          ...JSON.parse(String(data)),
        },
      })
      return rows([{}])
    }
    if (text.includes('from application_secrets')) {
      const value = this.applicationSecrets.get(String(values[1]))
      return rows(value === undefined ? [] : [{ value }])
    }
    if (text.startsWith('insert into application_secrets')) {
      this.applicationSecrets.set(String(values[1]), String(values[3]))
      return rows([{}])
    }
    if (text.startsWith('insert into applications_roles')) {
      const key = `${values[2]}:${values[3]}`
      if (this.applicationRoles.has(key)) return rows([])
      this.applicationRoles.add(key)
      return rows([{}])
    }
    if (text.includes('from organizations')) {
      const [, id, systemKey] = values
      return rows(
        [...this.organizations.entries()]
          .filter(
            ([candidateId, row]) =>
              candidateId === id ||
              (row.custom_data as Row).dosvitSystemKey === systemKey,
          )
          .map(([candidateId, row]) => ({ id: candidateId, ...row })),
      )
    }
    if (text.startsWith('insert into organizations')) {
      const [, id, name, description, data] = values
      this.organizations.set(String(id), {
        name,
        description,
        custom_data: JSON.parse(String(data)),
      })
      return rows([{}])
    }
    if (text.startsWith('update organizations')) {
      const [, id, name, description, data] = values
      const current = this.organizations.get(String(id))
      if (!current) throw new Error('update without row')
      this.organizations.set(String(id), {
        name,
        description,
        custom_data: {
          ...(current.custom_data as Row),
          ...JSON.parse(String(data)),
        },
      })
      return rows([{}])
    }
    throw new Error(`Unexpected statement: ${text.slice(0, 60)}`)
  }
}

describe('desiredLogtoClients', () => {
  it('derives the three clients and the system organization from the environment', () => {
    const desired = desiredLogtoClients(environment)

    expect(desired.management).toMatchObject({
      id: 'management0000000001',
      type: 'MachineToMachine',
      redirectUris: [],
      corsAllowedOrigins: [],
    })
    expect(desired.applications[0]).toMatchObject({
      id: 'public00000000000001',
      name: 'Public Web',
      description: 'DOSVIT Public Web OIDC application.',
      type: 'Traditional',
      redirectUris: ['https://hromada.example.org/auth/callback'],
      corsAllowedOrigins: ['https://hromada.example.org'],
    })
    expect(desired.applications[1].corsAllowedOrigins).toEqual([
      'https://admin.hromada.example.org',
    ])
    expect(desired.systemOrganization).toEqual({
      id: 'system00000000000001',
      name: 'DOSVIT System',
      description: 'Identity organization for DOSVIT platform operators.',
      customData: {
        dosvitOrganizationKind: 'system',
        dosvitSystemKey: 'dosvit-platform',
        managedBy: 'dosvit-identity-bootstrap',
      },
    })
  })

  it('rejects identifiers Logto cannot store and clients that share one', () => {
    expect(() =>
      desiredLogtoClients({
        ...environment,
        DOSVIT_LOGTO_PUBLIC_APPLICATION_ID: 'this-identifier-is-far-too-long',
      }),
    ).toThrow()
    expect(() =>
      desiredLogtoClients({
        ...environment,
        DOSVIT_LOGTO_ADMIN_APPLICATION_ID:
          environment.DOSVIT_LOGTO_PUBLIC_APPLICATION_ID,
      }),
    ).toThrow(/must differ/u)
    expect(() =>
      desiredLogtoClients({
        ...environment,
        DOSVIT_LOGTO_ADMIN_REDIRECT_URIS: 'not a url',
      }),
    ).toThrow()
  })
})

describe('applyLogtoClientBootstrap', () => {
  it('creates everything on an empty database and then reports unchanged', async () => {
    const database = new FakeLogtoDatabase()
    const desired = desiredLogtoClients(environment)

    const first = await applyLogtoClientBootstrap(database, desired)
    expect(first).toEqual({
      status: 'succeeded',
      outcome: 'changed',
      changes: [
        { resource: 'application', count: 3 },
        { resource: 'application-role', count: 1 },
        { resource: 'application-secret', count: 3 },
        { resource: 'organization', count: 1 },
      ],
    })
    expect(database.applicationRoles).toEqual(
      new Set(['management0000000001:management-role']),
    )
    expect(database.applicationSecrets.get('admin000000000000001')).toBe(
      'admin-secret-0123456789',
    )
    expect(database.applications.get('admin000000000000001')?.secret).toBe(
      'admin-secret-0123456789',
    )
    expect(database.statements.at(-1)).toBe('commit')

    const second = await applyLogtoClientBootstrap(database, desired)
    expect(second).toEqual({
      status: 'succeeded',
      outcome: 'unchanged',
      changes: [],
    })
  })

  it('rewrites a rotated secret and redirect set without touching the rest', async () => {
    const database = new FakeLogtoDatabase()
    await applyLogtoClientBootstrap(database, desiredLogtoClients(environment))

    const rotated = await applyLogtoClientBootstrap(
      database,
      desiredLogtoClients({
        ...environment,
        DOSVIT_PUBLIC_LOGTO_APP_SECRET: 'public-secret-rotated-0123',
        DOSVIT_LOGTO_ADMIN_REDIRECT_URIS:
          'https://admin.hromada.example.org/oauth2/callback,https://admin2.hromada.example.org/oauth2/callback',
      }),
    )

    expect(rotated).toEqual({
      status: 'succeeded',
      outcome: 'changed',
      changes: [
        { resource: 'application', count: 2 },
        { resource: 'application-secret', count: 1 },
      ],
    })
    const adminMetadata = database.applications.get('admin000000000000001')
      ?.custom_client_metadata as Row | undefined
    expect(adminMetadata?.corsAllowedOrigins).toEqual([
      'https://admin.hromada.example.org',
      'https://admin2.hromada.example.org',
    ])
  })

  it('refuses to repurpose a client or organization that belongs to something else', async () => {
    const database = new FakeLogtoDatabase()
    database.applications.set('public00000000000001', {
      type: 'SPA',
      name: 'Someone else',
      secret: 'x',
      description: null,
      oidc_client_metadata: {},
      custom_client_metadata: {},
      custom_data: {},
    })
    await expect(
      applyLogtoClientBootstrap(database, desiredLogtoClients(environment)),
    ).rejects.toMatchObject({ code: 'APPLICATION_DRIFT' })
    expect(database.statements.at(-1)).toBe('rollback')

    const other = new FakeLogtoDatabase()
    other.organizations.set('someotherorganization', {
      name: 'Claimed',
      description: null,
      custom_data: { dosvitSystemKey: 'dosvit-platform' },
    })
    await expect(
      applyLogtoClientBootstrap(other, desiredLogtoClients(environment)),
    ).rejects.toBeInstanceOf(LogtoClientBootstrapError)
  })

  it('fails closed when Logto has not seeded its Management API role', async () => {
    const database = new FakeLogtoDatabase()
    database.roles.length = 0

    await expect(
      applyLogtoClientBootstrap(database, desiredLogtoClients(environment)),
    ).rejects.toMatchObject({ code: 'MANAGEMENT_ROLE_MISSING' })
    expect(database.applications.size).toBe(0)
  })
})
