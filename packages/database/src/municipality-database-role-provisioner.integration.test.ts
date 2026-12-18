import { randomUUID } from 'node:crypto'

import { Client, escapeIdentifier, escapeLiteral } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  buildDatabaseUrl,
  loadLocalDatabaseConfig,
} from './local-database-config'
import {
  assertMunicipalityDatabaseRolePrivileges,
  inspectMunicipalityDatabaseRolePrivileges,
} from './municipality-database-role-privileges'
import {
  type MunicipalityDatabaseRoleCredentialDelivery,
  provisionMunicipalityDatabaseRoles,
} from './municipality-database-role-provisioner'

const local = loadLocalDatabaseConfig()
const suffix = randomUUID().replaceAll('-', '').slice(0, 10)
const databaseName = `dosvit_role_it_${suffix}`
const databaseOwner = `${databaseName}_owner`
const previewRole = `${databaseName}_preview`
const writableRole = `${databaseName}_write`
const membershipRole = `${databaseName}_group`
const memberRole = `${databaseName}_member`
const otherDatabaseName = `${databaseName}_other`
const baselineDatabaseName = `${databaseName}_baseline`
const otherDatabaseOwner = `${databaseName}_other_owner`
const initialWritableSecret = `Initial-Writable-${suffix}-Secret-2026!`

const adminUrl = buildDatabaseUrl(local, local.admin)
const candidateAdminUrl = new URL(adminUrl)
candidateAdminUrl.pathname = `/${databaseName}`
const candidateAdmin = { connectionString: candidateAdminUrl.toString() }
const admin = new Client({
  connectionString: adminUrl,
  application_name: 'dosvit-role-provisioner-integration-admin',
})

let publicConnectDatabases: readonly string[] = []
let credentialReceiptIndex = 0

const testCredentialSink = (
  onStage: (delivery: MunicipalityDatabaseRoleCredentialDelivery) => void,
) => ({
  stage: (delivery: MunicipalityDatabaseRoleCredentialDelivery) => {
    onStage(delivery)
    credentialReceiptIndex += 1
    return { receipt: `${databaseName}:receipt:${credentialReceiptIndex}` }
  },
  activate: () => undefined,
  abort: () => undefined,
})

const runtimeClient = (
  role: string,
  secret: string,
  database = databaseName,
): Client =>
  new Client({
    host: local.host,
    port: local.port,
    database,
    user: role,
    password: secret,
    application_name: 'dosvit-role-provisioner-runtime-probe',
    connectionTimeoutMillis: 2_000,
  })

const expectAuthenticationDenied = async (
  role: string,
  secret: string,
  database = databaseName,
): Promise<void> => {
  const client = runtimeClient(role, secret, database)
  await expect(client.connect()).rejects.toMatchObject({ code: '28P01' })
  await client.end().catch(() => undefined)
}

const expectStatementDenied = async (
  client: Client,
  text: string,
): Promise<void> => {
  await expect(client.query(text)).rejects.toMatchObject({ code: '42501' })
}

const terminateDatabaseConnections = async (
  database: string,
): Promise<void> => {
  await admin.query({
    text: `
      select pg_terminate_backend(pid)
      from pg_stat_activity
      where datname = $1 and pid <> pg_backend_pid()
    `,
    values: [database],
  })
}

beforeAll(async () => {
  await admin.connect()
  const publicConnections = await admin.query<{
    readonly databaseName: string
  }>(`
    select database.datname as "databaseName"
    from pg_database database
    cross join lateral aclexplode(
      coalesce(database.datacl, acldefault('d', database.datdba))
    ) privilege
    where privilege.grantee = 0 and privilege.privilege_type = 'CONNECT'
    order by database.datname
  `)
  publicConnectDatabases = publicConnections.rows.map(
    ({ databaseName: value }) => value,
  )
  for (const value of publicConnectDatabases) {
    if (value === 'template0' || value === 'template1') continue
    await admin.query(
      `revoke connect on database ${escapeIdentifier(value)} from public`,
    )
  }

  await admin.query(
    `create role ${escapeIdentifier(databaseOwner)} with nologin noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls`,
  )
  await admin.query(
    `create role ${escapeIdentifier(writableRole)} with login password ${escapeLiteral(initialWritableSecret)} inherit superuser createdb createrole replication bypassrls`,
  )
  await admin.query(
    `create role ${escapeIdentifier(membershipRole)} with nologin`,
  )
  await admin.query(`create role ${escapeIdentifier(memberRole)} with nologin`)
  await admin.query(
    `create role ${escapeIdentifier(otherDatabaseOwner)} with nologin`,
  )
  await admin.query(
    `create database ${escapeIdentifier(databaseName)} with owner ${escapeIdentifier(databaseOwner)} template template0`,
  )

  const candidate = new Client(candidateAdmin)
  await candidate.connect()
  try {
    await candidate.query(`set role ${escapeIdentifier(databaseOwner)}`)
    await candidate.query(`
      create table public.role_policy_probe (
        id bigint generated always as identity primary key,
        note text not null
      )
    `)
    await candidate.query(`
      create function public.role_policy_trigger()
      returns trigger language plpgsql as $$
      begin
        new.note := upper(new.note);
        return new;
      end
      $$
    `)
    await candidate.query(`
      create trigger role_policy_probe_normalize
      before insert or update on public.role_policy_probe
      for each row execute function public.role_policy_trigger()
    `)
    await candidate.query(`
      create function public.role_policy_function()
      returns integer language sql as $$ select 7 $$
    `)
    await candidate.query('reset role')
    await candidate.query(
      `grant create on schema public to ${escapeIdentifier(writableRole)}`,
    )
    await candidate.query(
      `grant all privileges on table public.role_policy_probe to ${escapeIdentifier(writableRole)}`,
    )
    await candidate.query(
      `grant all privileges on sequence public.role_policy_probe_id_seq to ${escapeIdentifier(writableRole)}`,
    )
    await candidate.query(
      `alter role ${escapeIdentifier(writableRole)} in database ${escapeIdentifier(databaseName)} set work_mem to '64MB'`,
    )
    await candidate.query(
      `grant ${escapeIdentifier(membershipRole)} to ${escapeIdentifier(writableRole)}`,
    )
    await candidate.query(
      `grant ${escapeIdentifier(writableRole)} to ${escapeIdentifier(memberRole)}`,
    )
  } finally {
    await candidate.end()
  }
})

afterAll(async () => {
  for (const database of [
    databaseName,
    otherDatabaseName,
    baselineDatabaseName,
  ]) {
    await terminateDatabaseConnections(database).catch(() => undefined)
    await admin
      .query(`drop database if exists ${escapeIdentifier(database)}`)
      .catch(() => undefined)
  }
  for (const role of [
    previewRole,
    writableRole,
    databaseOwner,
    membershipRole,
    memberRole,
    otherDatabaseOwner,
  ]) {
    await admin
      .query(`drop role if exists ${escapeIdentifier(role)}`)
      .catch(() => undefined)
  }
  const remainingDatabases = await admin
    .query<{ readonly databaseName: string }>({
      text: `
        select datname as "databaseName" from pg_database
        where datname = any($1::text[])
      `,
      values: [[...publicConnectDatabases]],
    })
    .catch(() => ({ rows: [] }))
  for (const { databaseName: value } of remainingDatabases.rows) {
    await admin
      .query(`grant connect on database ${escapeIdentifier(value)} to public`)
      .catch(() => undefined)
  }
  await admin.end()
})

describe('municipality database role provisioner (real PostgreSQL)', () => {
  it('binds, rotates, proves, and repairs the exact blue/green role boundary', async () => {
    await admin.query(
      `create role ${escapeIdentifier(previewRole)} with login password ${escapeLiteral(`Unbound-Preview-${suffix}-Secret-2026!`)}`,
    )
    let collisionSinkCalled = false
    await expect(
      provisionMunicipalityDatabaseRoles({
        candidateAdmin,
        expectedDatabaseName: databaseName,
        expectedDatabaseOwner: databaseOwner,
        previewRole,
        writableRole,
        credentialSink: testCredentialSink(() => {
          collisionSinkCalled = true
        }),
      }),
    ).rejects.toThrow('preview role collides')
    expect(collisionSinkCalled).toBe(false)
    await admin.query(`drop role ${escapeIdentifier(previewRole)}`)

    await admin.query(
      `create database ${escapeIdentifier(baselineDatabaseName)} with owner ${escapeIdentifier(otherDatabaseOwner)} template template0`,
    )
    let unsafeBaselineSinkCalled = false
    await expect(
      provisionMunicipalityDatabaseRoles({
        candidateAdmin,
        expectedDatabaseName: databaseName,
        expectedDatabaseOwner: databaseOwner,
        previewRole,
        writableRole,
        credentialSink: testCredentialSink(() => {
          unsafeBaselineSinkCalled = true
        }),
      }),
    ).rejects.toThrow('PUBLIC CONNECT baseline')
    expect(unsafeBaselineSinkCalled).toBe(false)
    await admin.query(`drop database ${escapeIdentifier(baselineDatabaseName)}`)

    let firstDelivery: MunicipalityDatabaseRoleCredentialDelivery | null = null
    const first = await provisionMunicipalityDatabaseRoles({
      candidateAdmin,
      expectedDatabaseName: databaseName,
      expectedDatabaseOwner: databaseOwner,
      previewRole,
      writableRole,
      credentialSink: testCredentialSink((delivery) => {
        firstDelivery = delivery
      }),
    })
    expect(first.previewRoleCreated).toBe(true)
    expect(firstDelivery).not.toBeNull()
    const firstCredentials =
      firstDelivery as unknown as MunicipalityDatabaseRoleCredentialDelivery
    expect(firstCredentials.preview.secret).not.toBe(
      firstCredentials.writable.secret,
    )
    expect(firstCredentials.bindingChecksum).toBe(first.summaryChecksum)
    const serializedResult = JSON.stringify(first)
    expect(serializedResult).not.toContain(firstCredentials.preview.secret)
    expect(serializedResult).not.toContain(firstCredentials.writable.secret)
    expect(serializedResult).not.toContain('SCRAM-SHA-256')
    assertMunicipalityDatabaseRolePrivileges(
      first.privilegeEvidence,
      first.privilegeEvidence.fingerprintChecksum,
    )

    let failedCommitDelivery: MunicipalityDatabaseRoleCredentialDelivery | null =
      null
    let failedCommitAborted = false
    let failedCommitActivated = false
    let failedCommitError: unknown = null
    try {
      await provisionMunicipalityDatabaseRoles({
        candidateAdmin,
        expectedDatabaseName: databaseName,
        expectedDatabaseOwner: databaseOwner,
        previewRole,
        writableRole,
        credentialSink: {
          stage: async (delivery) => {
            failedCommitDelivery = delivery
            const terminated = await admin.query<{
              readonly terminated: boolean
            }>({
              text: `
                select pg_terminate_backend(pid) as terminated
                from pg_stat_activity
                where datname = $1
                  and application_name =
                    'dosvit-municipality-database-role-provisioning'
              `,
              values: [databaseName],
            })
            expect(terminated.rows.some(({ terminated: value }) => value)).toBe(
              true,
            )
            return { receipt: `${databaseName}:failed-commit-receipt` }
          },
          activate: () => {
            failedCommitActivated = true
          },
          abort: () => {
            failedCommitAborted = true
          },
        },
      })
    } catch (error) {
      failedCommitError = error
    }
    expect(failedCommitError).toBeInstanceOf(Error)
    expect(String(failedCommitError)).toContain('transaction commit failed')
    expect(failedCommitAborted).toBe(true)
    expect(failedCommitActivated).toBe(false)
    const failedCredentials =
      failedCommitDelivery as unknown as MunicipalityDatabaseRoleCredentialDelivery
    expect(String(failedCommitError)).not.toContain(
      failedCredentials.preview.secret,
    )
    expect(String(failedCommitError)).not.toContain(
      failedCredentials.writable.secret,
    )
    await expectAuthenticationDenied(
      previewRole,
      failedCredentials.preview.secret,
    )
    await expectAuthenticationDenied(
      writableRole,
      failedCredentials.writable.secret,
    )

    await expectAuthenticationDenied(
      writableRole,
      firstCredentials.preview.secret,
    )
    await expectAuthenticationDenied(
      previewRole,
      firstCredentials.writable.secret,
    )
    await expectAuthenticationDenied(writableRole, initialWritableSecret)

    const preview = runtimeClient(previewRole, firstCredentials.preview.secret)
    const writable = runtimeClient(
      writableRole,
      firstCredentials.writable.secret,
    )
    await preview.connect()
    await writable.connect()
    try {
      expect(
        (
          await preview.query<{
            readonly currentUser: string
            readonly databaseName: string
          }>(`
            select current_user as "currentUser",
              current_database() as "databaseName"
          `)
        ).rows[0],
      ).toEqual({ currentUser: previewRole, databaseName })
      expect(
        (
          await writable.query<{
            readonly currentUser: string
            readonly databaseName: string
          }>(`
            select current_user as "currentUser",
              current_database() as "databaseName"
          `)
        ).rows[0],
      ).toEqual({ currentUser: writableRole, databaseName })
      expect(
        (
          await preview.query<{ readonly searchPath: string }>(
            `select current_setting('search_path') as "searchPath"`,
          )
        ).rows[0]?.searchPath,
      ).toBe('pg_catalog, public')

      await preview.query('select id, note from public.role_policy_probe')
      await expectStatementDenied(
        preview,
        `insert into public.role_policy_probe (note) values ('preview denied')`,
      )
      await expectStatementDenied(
        preview,
        'truncate table public.role_policy_probe',
      )
      await expectStatementDenied(preview, 'create schema preview_escape')
      await expectStatementDenied(
        preview,
        'create temporary table preview_temp (id integer)',
      )
      await expectStatementDenied(
        preview,
        `select nextval('public.role_policy_probe_id_seq')`,
      )
      await expectStatementDenied(
        preview,
        'select public.role_policy_function()',
      )

      const inserted = await writable.query<{
        readonly id: string
        readonly note: string
      }>(`
        insert into public.role_policy_probe (note)
        values ('writable trigger') returning id::text, note
      `)
      expect(inserted.rows[0]?.note).toBe('WRITABLE TRIGGER')
      const insertedId = inserted.rows[0]?.id
      await writable.query({
        text: `update public.role_policy_probe set note = 'updated' where id = $1`,
        values: [insertedId],
      })
      await writable.query({
        text: 'delete from public.role_policy_probe where id = $1',
        values: [insertedId],
      })
      await expectStatementDenied(
        writable,
        'truncate table public.role_policy_probe',
      )
      await expectStatementDenied(writable, 'create schema writable_escape')
      await expectStatementDenied(
        writable,
        'create temporary table writable_temp (id integer)',
      )
      await expectStatementDenied(
        writable,
        `select setval('public.role_policy_probe_id_seq', 1, false)`,
      )
      await expectStatementDenied(
        writable,
        'select public.role_policy_function()',
      )
      const deniedTablePrivileges = await writable.query<{
        readonly truncateDenied: boolean
        readonly referencesDenied: boolean
        readonly triggerDenied: boolean
      }>(`
        select
          not has_table_privilege(current_user, 'public.role_policy_probe', 'TRUNCATE')
            as "truncateDenied",
          not has_table_privilege(current_user, 'public.role_policy_probe', 'REFERENCES')
            as "referencesDenied",
          not has_table_privilege(current_user, 'public.role_policy_probe', 'TRIGGER')
            as "triggerDenied"
      `)
      expect(deniedTablePrivileges.rows[0]).toEqual({
        truncateDenied: true,
        referencesDenied: true,
        triggerDenied: true,
      })
    } finally {
      await preview.end()
      await writable.end()
    }

    const candidate = new Client(candidateAdmin)
    await candidate.connect()
    try {
      await candidate.query(`set role ${escapeIdentifier(databaseOwner)}`)
      await candidate.query(`
        create table public.role_policy_future (
          id bigint generated always as identity primary key,
          note text not null
        )
      `)
      await candidate.query(`
        create function public.role_policy_future_function()
        returns integer language sql as $$ select 11 $$
      `)
      await candidate.query('reset role')
    } finally {
      await candidate.end()
    }
    const futureEvidence = await inspectMunicipalityDatabaseRolePrivileges({
      candidateAdmin,
      expectedDatabaseName: databaseName,
      previewRole,
      writableRole,
    })
    assertMunicipalityDatabaseRolePrivileges(
      futureEvidence,
      futureEvidence.fingerprintChecksum,
    )

    const previewFuture = runtimeClient(
      previewRole,
      firstCredentials.preview.secret,
    )
    const writableFuture = runtimeClient(
      writableRole,
      firstCredentials.writable.secret,
    )
    await previewFuture.connect()
    await writableFuture.connect()
    try {
      await previewFuture.query('select * from public.role_policy_future')
      await expectStatementDenied(
        previewFuture,
        `insert into public.role_policy_future (note) values ('denied')`,
      )
      await writableFuture.query(
        `insert into public.role_policy_future (note) values ('future write')`,
      )
      await expectStatementDenied(
        writableFuture,
        'select public.role_policy_future_function()',
      )
    } finally {
      await previewFuture.end()
      await writableFuture.end()
    }

    await admin.query(
      `create database ${escapeIdentifier(otherDatabaseName)} with owner ${escapeIdentifier(otherDatabaseOwner)} template template0`,
    )
    await admin.query(
      `revoke all privileges on database ${escapeIdentifier(otherDatabaseName)} from public`,
    )
    const afterDeniedDatabase = await inspectMunicipalityDatabaseRolePrivileges(
      {
        candidateAdmin,
        expectedDatabaseName: databaseName,
        previewRole,
        writableRole,
      },
    )
    expect(afterDeniedDatabase.fingerprintChecksum).toBe(
      futureEvidence.fingerprintChecksum,
    )
    await admin.query(
      `grant connect on database ${escapeIdentifier(otherDatabaseName)} to ${escapeIdentifier(previewRole)}`,
    )
    const afterCrossDatabaseGrant =
      await inspectMunicipalityDatabaseRolePrivileges({
        candidateAdmin,
        expectedDatabaseName: databaseName,
        previewRole,
        writableRole,
      })
    expect(afterCrossDatabaseGrant.unexpectedDatabaseConnectionCount).toBe(1)
    expect(afterCrossDatabaseGrant.fingerprintChecksum).not.toBe(
      futureEvidence.fingerprintChecksum,
    )
    expect(() =>
      assertMunicipalityDatabaseRolePrivileges(
        afterCrossDatabaseGrant,
        futureEvidence.fingerprintChecksum,
      ),
    ).toThrow()
    await admin.query(
      `revoke connect on database ${escapeIdentifier(otherDatabaseName)} from ${escapeIdentifier(previewRole)}`,
    )
    const afterCrossDatabaseRepair =
      await inspectMunicipalityDatabaseRolePrivileges({
        candidateAdmin,
        expectedDatabaseName: databaseName,
        previewRole,
        writableRole,
      })
    expect(afterCrossDatabaseRepair.fingerprintChecksum).toBe(
      futureEvidence.fingerprintChecksum,
    )

    await admin.query(
      `alter database ${escapeIdentifier(otherDatabaseName)} owner to ${escapeIdentifier(databaseOwner)}`,
    )
    await expect(
      provisionMunicipalityDatabaseRoles({
        candidateAdmin,
        expectedDatabaseName: databaseName,
        expectedDatabaseOwner: databaseOwner,
        previewRole,
        writableRole,
        credentialSink: testCredentialSink(() => undefined),
      }),
    ).rejects.toThrow('bound to another database')
    await admin.query(
      `alter database ${escapeIdentifier(otherDatabaseName)} owner to ${escapeIdentifier(otherDatabaseOwner)}`,
    )

    const driftClient = new Client(candidateAdmin)
    await driftClient.connect()
    try {
      await driftClient.query(
        `grant create on schema public to ${escapeIdentifier(writableRole)}`,
      )
      await driftClient.query(
        `grant truncate, references, trigger on table public.role_policy_probe to ${escapeIdentifier(writableRole)}`,
      )
      await driftClient.query(
        `grant update (note) on table public.role_policy_probe to ${escapeIdentifier(previewRole)}`,
      )
      await driftClient.query(
        `grant usage on sequence public.role_policy_probe_id_seq to ${escapeIdentifier(previewRole)}`,
      )
      await driftClient.query(
        `grant select, update on sequence public.role_policy_probe_id_seq to ${escapeIdentifier(writableRole)}`,
      )
      await driftClient.query(
        `grant execute on function public.role_policy_function() to public, ${escapeIdentifier(previewRole)}, ${escapeIdentifier(writableRole)}`,
      )
      await driftClient.query(
        `alter role ${escapeIdentifier(writableRole)} set work_mem to '64MB'`,
      )
      await driftClient.query(
        `grant pg_read_all_data to ${escapeIdentifier(previewRole)}`,
      )
      await driftClient.query(
        `grant ${escapeIdentifier(writableRole)} to ${escapeIdentifier(memberRole)}`,
      )
      await driftClient.query(
        `alter role ${escapeIdentifier(writableRole)} with createdb bypassrls`,
      )
      await driftClient.query(`set role ${escapeIdentifier(databaseOwner)}`)
      await driftClient.query(`
        create function public.role_policy_unsafe_function()
        returns integer language sql security definer as $$ select 13 $$
      `)
      await driftClient.query('reset role')
    } finally {
      await driftClient.end()
    }
    const drifted = await inspectMunicipalityDatabaseRolePrivileges({
      candidateAdmin,
      expectedDatabaseName: databaseName,
      previewRole,
      writableRole,
    })
    expect(drifted.securityDefinerRoutineCount).toBe(1)
    expect(drifted.roleMembershipCount).toBeGreaterThan(0)
    expect(drifted.roleConfigurationDriftCount).toBeGreaterThan(0)
    expect(drifted.relationPrivilegeDriftCount).toBeGreaterThan(0)
    expect(drifted.columnPrivilegeDriftCount).toBeGreaterThan(0)
    expect(drifted.sequencePrivilegeDriftCount).toBeGreaterThan(0)
    expect(drifted.routinePrivilegeDriftCount).toBeGreaterThan(0)
    await expect(
      provisionMunicipalityDatabaseRoles({
        candidateAdmin,
        expectedDatabaseName: databaseName,
        expectedDatabaseOwner: databaseOwner,
        previewRole,
        writableRole,
        credentialSink: testCredentialSink(() => undefined),
      }),
    ).rejects.toThrow('SECURITY DEFINER')
    const repair = new Client(candidateAdmin)
    await repair.connect()
    try {
      await repair.query(
        'alter function public.role_policy_unsafe_function() security invoker',
      )
    } finally {
      await repair.end()
    }

    let rotatedDelivery: MunicipalityDatabaseRoleCredentialDelivery | null =
      null
    const rotated = await provisionMunicipalityDatabaseRoles({
      candidateAdmin,
      expectedDatabaseName: databaseName,
      expectedDatabaseOwner: databaseOwner,
      previewRole,
      writableRole,
      credentialSink: testCredentialSink((delivery) => {
        rotatedDelivery = delivery
      }),
    })
    const rotatedCredentials =
      rotatedDelivery as unknown as MunicipalityDatabaseRoleCredentialDelivery
    expect(rotated.previewRoleCreated).toBe(false)
    expect(rotatedCredentials.preview.secret).not.toBe(
      firstCredentials.preview.secret,
    )
    expect(rotatedCredentials.writable.secret).not.toBe(
      firstCredentials.writable.secret,
    )
    assertMunicipalityDatabaseRolePrivileges(
      rotated.privilegeEvidence,
      rotated.privilegeEvidence.fingerprintChecksum,
    )
    await expectAuthenticationDenied(
      previewRole,
      firstCredentials.preview.secret,
    )
    await expectAuthenticationDenied(
      writableRole,
      firstCredentials.writable.secret,
    )
    const rotatedPreview = runtimeClient(
      previewRole,
      rotatedCredentials.preview.secret,
    )
    const rotatedWritable = runtimeClient(
      writableRole,
      rotatedCredentials.writable.secret,
    )
    await rotatedPreview.connect()
    await rotatedWritable.connect()
    await rotatedPreview.end()
    await rotatedWritable.end()

    let wrongIdentitySinkCalled = false
    await expect(
      provisionMunicipalityDatabaseRoles({
        candidateAdmin,
        expectedDatabaseName: `${databaseName}_wrong`,
        expectedDatabaseOwner: databaseOwner,
        previewRole,
        writableRole,
        credentialSink: testCredentialSink(() => {
          wrongIdentitySinkCalled = true
        }),
      }),
    ).rejects.toThrow('identity or owner')
    expect(wrongIdentitySinkCalled).toBe(false)
  })
})
