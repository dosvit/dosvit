import { dosvitOrganizationRoleApiScopes } from '@dosvit/auth-logto/access-policy'
import { checksumExpectedMunicipalityCandidateImportRoleSeal } from '@dosvit/database/municipality-candidate-import-role-model'
import type { Client, ClientConfig } from 'pg'
import { describe, expect, it, vi } from 'vitest'

import { checksumJson } from './canonical-json'
import { checksumIdentityMigrationTargetState } from './identity/postgres-identity-migration-target'
import { municipalityMigrationCatalogChecksum } from './municipality-blue-green-model'
import { createTestCandidateSchemaExpectation } from './municipality-blue-green-test-fixture'
import {
  createPostgresLogtoMunicipalityLiveIdentityReconciler,
  MunicipalityLiveIdentityReconciliationError,
} from './municipality-live-identity-reconciliation'

const checksum = (value: string): string => checksumJson(value)
const municipalityId = '00000000-0000-4000-8000-000000000981'
const actorIds = {
  citizen: '00000000-0000-4000-8000-000000000982',
  staff: '00000000-0000-4000-8000-000000000983',
}

const candidateRoute = {
  clusterKey: 'local-primary',
  databaseName: 'dosvit_fictional_identity_green',
  databaseOwner: 'dosvit_fictional_identity_owner',
  databaseRole: 'dosvit_fictional_identity_preview',
} as const
const candidateImportRole = 'dosvit_fictional_identity_import'

const bundle = {
  kind: 'dosvit-municipality-fresh-target/v1',
  municipalityId,
  municipalityKey: 'fictional-identity',
  logtoOrganizationId: 'org_fictional_identity',
  catalogVersion: 1,
  catalogChecksum: municipalityMigrationCatalogChecksum,
  currentRoute: {
    clusterKey: 'local-primary',
    databaseName: 'dosvit_fictional_identity_blue',
    databaseOwner: 'dosvit_fictional_identity_blue_owner',
    databaseRole: 'dosvit_fictional_identity_blue_app',
    updatedAt: '2026-08-02T08:00:00.000Z',
  },
  candidateRoute,
  candidateWritableRole: 'dosvit_fictional_identity_app',
  candidateRolePrivilegeChecksum: checksum('role-privileges'),
  candidateImportRole,
  candidateImportRolePrivilegeChecksum: checksum('import-role-open'),
  candidateImportRoleSealChecksum:
    checksumExpectedMunicipalityCandidateImportRoleSeal({
      databaseName: candidateRoute.databaseName,
      databaseOwner: candidateRoute.databaseOwner,
      importRole: candidateImportRole,
    }),
  runtimeFleetAuthorityChecksum: checksum('runtime-authorities'),
  candidateSchema: createTestCandidateSchemaExpectation(checksum('migrations')),
  tenantMigrationPlan: {
    checksum: checksum('migrations'),
    migrationCount: 52,
    tailMigrationId: '0051_ambitious_jigsaw',
  },
  core: {
    manifestChecksum: checksum('core-manifest'),
    reconciliationChecksum: checksum('core-reconciliation'),
    completionEvidenceChecksum: checksum('core-completion'),
  },
  identity: {
    manifestChecksum: checksum('identity-manifest'),
    reconciliationChecksum: checksum('identity-reconciliation'),
    completionEvidenceChecksum: checksum('identity-completion'),
  },
  municipalityAuthority: {
    featureKey: 'core-shell',
    manifestChecksum: checksum('core-manifest'),
    cutoverPlanChecksum: checksum('core-cutover-plan'),
    writeOpenApprovalKey: {
      keyId: checksum('core-approval-key'),
      publicKeySpkiBase64: 'ZmFrZQ==',
    },
  },
  identityAuthority: {
    featureKey: 'identity',
    manifestChecksum: checksum('identity-manifest'),
    cutoverPlanChecksum: checksum('identity-cutover-plan'),
    writeOpenApprovalKey: {
      keyId: checksum('identity-approval-key'),
      publicKeySpkiBase64: 'ZmFrZQ==',
    },
  },
  featureAssignments: [],
  featureManifests: [],
  allowedBaselineRows: [
    { table: 'dosvit_tenant_identity', rowCount: 1 },
    { table: 'legacy_actor_source_mappings', rowCount: 2 },
    { table: 'legacy_migration_checkpoints', rowCount: 1 },
    { table: 'tenant_actors', rowCount: 2 },
  ],
  objectNamespace: {
    kind: 'empty-production-prefix',
    bucket: 'dosvit-production-objects',
    prefix: `originals/${municipalityId}/`,
  },
  cutover: { strategy: 'short-write-freeze', maximumFreezeMinutes: 30 },
} as const

const actors = [
  {
    id: actorIds.citizen,
    municipalityId,
    logtoSubject: 'user-citizen',
    logtoOrganizationId: bundle.logtoOrganizationId,
    displayName: 'Citizen Example',
    email: 'citizen@example.test',
    hasMemberProfile: true,
    hasStaffProfile: false,
  },
  {
    id: actorIds.staff,
    municipalityId,
    logtoSubject: 'user-staff',
    logtoOrganizationId: bundle.logtoOrganizationId,
    displayName: 'Staff Example',
    email: 'staff@example.test',
    hasMemberProfile: false,
    hasStaffProfile: true,
  },
] as const

const mappings = [
  {
    mappingKey: 'mapping-citizen',
    scopeId: `${municipalityId}/identity`,
    sourceKey: 'citizen:10',
    targetActorId: actorIds.citizen,
    manifestChecksum: bundle.identity.manifestChecksum,
  },
  {
    mappingKey: 'mapping-staff',
    scopeId: `${municipalityId}/identity`,
    sourceKey: 'admin:20',
    targetActorId: actorIds.staff,
    manifestChecksum: bundle.identity.manifestChecksum,
  },
] as const

const targetChecksum = (staffRole: 'manager' | 'admin' = 'manager'): string =>
  checksumIdentityMigrationTargetState({
    actors: actors.map(
      ({ hasMemberProfile: _member, hasStaffProfile: _staff, ...actor }) =>
        actor,
    ),
    profiles: [
      { actorId: actorIds.citizen, kind: 'citizen' },
      { actorId: actorIds.staff, kind: 'staff' },
    ],
    mappings,
    organizationRoles: [
      {
        actorId: actorIds.citizen,
        logtoSubject: 'user-citizen',
        role: 'member',
      },
      {
        actorId: actorIds.staff,
        logtoSubject: 'user-staff',
        role: staffRole,
      },
    ],
  })

const member = (id: string, role: 'member' | 'manager' | 'admin') => ({
  id,
  displayName: id,
  email: `${id}@example.test`,
  avatarUrl: null,
  roles: [role] as const,
  isSuspended: false,
  lastSignInAt: null,
  createdAt: new Date('2026-07-01T00:00:00.000Z'),
})

const fixture = (
  options: {
    readonly checkpointStaffRole?: 'manager' | 'admin'
    readonly liveStaffRole?: 'manager' | 'admin'
    readonly extraMember?: boolean
    readonly municipalityKey?: string
    readonly connectedRole?: string
    readonly changeBetweenCollections?: boolean
    readonly driftAuthorization?: boolean
  } = {},
) => {
  const liveStaffRole = options.liveStaffRole ?? 'manager'
  const scopeIds = new Map(
    [...new Set(Object.values(dosvitOrganizationRoleApiScopes).flat())].map(
      (name, index) => [name, `scope-${index}`] as const,
    ),
  )
  const roleDefinitions = [
    { id: 'role-member', name: 'member' as const },
    { id: 'role-manager', name: 'manager' as const },
    { id: 'role-admin', name: 'admin' as const },
  ].map((role) => ({
    ...role,
    description: null,
    type: 'User' as const,
    resourceScopeIds: dosvitOrganizationRoleApiScopes[role.name].map(
      (scopeName) => scopeIds.get(scopeName) as string,
    ),
  }))
  if (options.driftAuthorization) {
    roleDefinitions[1]?.resourceScopeIds.splice(0, 1)
  }
  const members = [
    member('user-citizen', 'member'),
    member('user-staff', liveStaffRole),
    ...(options.extraMember ? [member('user-extra', 'member')] : []),
  ]
  let membershipCollection = 0
  const effectiveStaffRole = (): 'manager' | 'admin' =>
    options.changeBetweenCollections && membershipCollection > 1
      ? 'admin'
      : liveStaffRole
  const query = vi.fn(async (queryInput: unknown) => {
    const text =
      typeof queryInput === 'string'
        ? queryInput
        : String((queryInput as { readonly text: string }).text)
    if (text.includes('current_database()')) {
      return {
        rows: [
          {
            databaseName: candidateRoute.databaseName,
            databaseRole: options.connectedRole ?? candidateRoute.databaseRole,
          },
        ],
      }
    }
    if (text.includes('from dosvit_tenant_identity')) {
      return { rows: [{ municipalityId }] }
    }
    if (text.includes('from tenant_actors actor')) return { rows: actors }
    if (text.includes('from legacy_actor_source_mappings')) {
      return { rows: mappings }
    }
    if (text.includes('from legacy_migration_checkpoints')) {
      return {
        rows: [
          {
            manifestChecksum: bundle.identity.manifestChecksum,
            revision: 1,
            status: 'completed',
            cursor: null,
            extractedRecordCount: mappings.length,
            loadedRecordCount: actors.length,
            sourceChecksum: checksum('identity-source'),
            targetChecksum: targetChecksum(options.checkpointStaffRole),
          },
        ],
      }
    }
    return { rows: [] }
  })
  const client = {
    connect: vi.fn(async () => undefined),
    end: vi.fn(async () => undefined),
    query,
  } as unknown as Pick<Client, 'connect' | 'end' | 'query'>
  const clientFactory = vi.fn((_config: ClientConfig) => client)
  const management = {
    listOrganizations: vi.fn(async () => [
      {
        id: bundle.logtoOrganizationId,
        name: 'Fictional Identity Municipality',
        description: null,
        customData: {
          dosvitMunicipalityId: municipalityId,
          dosvitMunicipalityKey:
            options.municipalityKey ?? bundle.municipalityKey,
          managedBy: 'dosvit-identity-bootstrap',
        },
      },
    ]),
    listOrganizationRoles: vi.fn(async () => roleDefinitions),
    listResources: vi.fn(async () => [
      {
        id: 'resource-dosvit-api',
        name: 'DOSVIT API',
        indicator: 'https://api.example.test',
        accessTokenTtl: 3_600,
        scopes: [...scopeIds].map(([name, id]) => ({
          id,
          name,
          description: null,
        })),
      },
    ]),
    listOrganizationUserIds: vi.fn(async () => members.map(({ id }) => id)),
    listOrganizationUserRoleIds: vi.fn(async (_org: string, id: string) => {
      const roleId =
        id === 'user-citizen' || id === 'user-extra'
          ? 'role-member'
          : id === 'user-staff'
            ? effectiveStaffRole() === 'manager'
              ? 'role-manager'
              : 'role-admin'
            : undefined
      return roleId ? [roleId] : []
    }),
  }
  const memberships = {
    listMembers: vi.fn(async () => {
      membershipCollection += 1
      return members.map((item) =>
        item.id === 'user-staff'
          ? member('user-staff', effectiveStaffRole())
          : item,
      )
    }),
  }
  return { clientFactory, client, management, memberships }
}

const createReconciler = (state: ReturnType<typeof fixture>) =>
  createPostgresLogtoMunicipalityLiveIdentityReconciler({
    candidatePreview: { host: 'postgres.test', password: 'secret' },
    management: state.management,
    memberships: state.memberships,
    clientFactory: state.clientFactory,
    now: () => new Date('2026-08-02T10:10:00.000Z'),
  })

const input = {
  bundle,
  completionChecksum: checksum('completion'),
  importCompletedAt: '2026-08-02T10:00:00.000Z',
}

describe('live municipality identity reconciliation', () => {
  it('binds the exact candidate actors to active Logto members and role IDs', async () => {
    const state = fixture()
    const result = await createReconciler(state).verify(input)

    expect(result.liveIdentityReconciliationChecksum).toMatch(/^[a-f0-9]{64}$/u)
    expect(state.clientFactory).toHaveBeenCalledWith(
      expect.objectContaining({
        database: candidateRoute.databaseName,
        user: candidateRoute.databaseRole,
      }),
    )
    expect(state.client.end).toHaveBeenCalledOnce()
  })

  it('rejects manager-to-admin drift even though both are staff roles', async () => {
    await expect(
      createReconciler(
        fixture({ checkpointStaffRole: 'manager', liveStaffRole: 'admin' }),
      ).verify(input),
    ).rejects.toThrow('differs from the reviewed migration')
  })

  it('rejects Logto mutation between the two pre-activation collections', async () => {
    await expect(
      createReconciler(fixture({ changeBetweenCollections: true })).verify(
        input,
      ),
    ).rejects.toThrow('changed during pre-activation verification')
  })

  it('rejects an extra live organization member', async () => {
    await expect(
      createReconciler(fixture({ extraMember: true })).verify(input),
    ).rejects.toThrow('do not exactly match')
  })

  it('rejects municipality organization metadata drift', async () => {
    await expect(
      createReconciler(
        fixture({ municipalityKey: 'other-municipality' }),
      ).verify(input),
    ).rejects.toBeInstanceOf(MunicipalityLiveIdentityReconciliationError)
  })

  it('rejects live canonical organization-role permission drift', async () => {
    await expect(
      createReconciler(fixture({ driftAuthorization: true })).verify(input),
    ).rejects.toThrow('role permissions drifted')
  })

  it('rejects a connection that did not use the preview runtime role', async () => {
    await expect(
      createReconciler(fixture({ connectedRole: 'candidate_admin' })).verify(
        input,
      ),
    ).rejects.toThrow('unreviewed candidate role')
  })

  it('honors an activation-attempt cancellation before opening connections', async () => {
    const state = fixture()
    const controller = new AbortController()
    controller.abort()

    await expect(
      createReconciler(state).verify({ ...input, signal: controller.signal }),
    ).rejects.toThrow('cancelled or exceeded its deadline')
    expect(state.clientFactory).not.toHaveBeenCalled()
  })
})
