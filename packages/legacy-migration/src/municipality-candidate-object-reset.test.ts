import { createHash } from 'node:crypto'
import { checksumExpectedMunicipalityCandidateImportRoleSeal } from '@dosvit/database/municipality-candidate-import-role-model'
import { describe, expect, it, vi } from 'vitest'
import {
  checksumMunicipalityFreshTargetBundle,
  municipalityMigrationCatalogChecksum,
} from './municipality-blue-green-model'
import { createTestCandidateSchemaExpectation } from './municipality-blue-green-test-fixture'
import {
  checksumMunicipalityCandidateObjectInventoryPayload,
  inspectMunicipalityCandidateObjectInventory,
} from './municipality-candidate-object-inventory'
import {
  type MunicipalityCandidateObjectConditionalDeleteClient,
  type MunicipalityCandidateObjectResetGuard,
  municipalityCandidateObjectResetConfirmation,
  resetMunicipalityCandidateObjectPrefix,
} from './municipality-candidate-object-reset'
import type { MunicipalityFreshTargetAttemptLease } from './municipality-fresh-target-attempt-lease'

const municipalityId = '00000000-0000-4000-8000-000000000799'
const checksum = (value: string): string =>
  createHash('sha256').update(value).digest('hex')
const bundle = {
  kind: 'dosvit-municipality-fresh-target/v1',
  municipalityId,
  municipalityKey: 'fictional-object-reset',
  logtoOrganizationId: 'org_fictional_object_reset',
  catalogVersion: 1,
  catalogChecksum: municipalityMigrationCatalogChecksum,
  currentRoute: {
    clusterKey: 'local-primary',
    databaseName: 'dosvit_fictional_blue',
    databaseOwner: 'dosvit_fictional_blue_owner',
    databaseRole: 'dosvit_fictional_blue_app',
    updatedAt: '2026-08-02T09:00:00.000Z',
  },
  candidateRoute: {
    clusterKey: 'local-primary',
    databaseName: 'dosvit_fictional_green',
    databaseOwner: 'dosvit_fictional_green_owner',
    databaseRole: 'dosvit_fictional_green_preview',
  },
  candidateWritableRole: 'dosvit_fictional_green_app',
  candidateRolePrivilegeChecksum: checksum('candidate-roles'),
  candidateImportRole: 'dosvit_fictional_green_import',
  candidateImportRolePrivilegeChecksum: checksum('candidate-import-role'),
  candidateImportRoleSealChecksum:
    checksumExpectedMunicipalityCandidateImportRoleSeal({
      databaseName: 'dosvit_fictional_green',
      databaseOwner: 'dosvit_fictional_green_owner',
      importRole: 'dosvit_fictional_green_import',
    }),
  runtimeFleetAuthorityChecksum: checksum('runtime-fleet-authorities'),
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
    cutoverPlanChecksum: checksum('core-plan'),
    writeOpenApprovalKey: {
      keyId: checksum('core-key'),
      publicKeySpkiBase64: 'ZmFrZQ==',
    },
  },
  identityAuthority: {
    featureKey: 'identity',
    manifestChecksum: checksum('identity-manifest'),
    cutoverPlanChecksum: checksum('identity-plan'),
    writeOpenApprovalKey: {
      keyId: checksum('identity-key'),
      publicKeySpkiBase64: 'ZmFrZQ==',
    },
  },
  featureAssignments: [{ featureKey: 'links', enabled: true, revision: 1 }],
  featureManifests: [
    {
      featureKey: 'links',
      manifestChecksum: checksum('links-manifest'),
      cutoverPlanChecksum: checksum('links-plan'),
      writeOpenApprovalKey: {
        keyId: checksum('links-key'),
        publicKeySpkiBase64: 'ZmFrZQ==',
      },
    },
  ],
  allowedBaselineRows: [{ table: 'dosvit_tenant_identity', rowCount: 1 }],
  objectNamespace: {
    kind: 'empty-production-prefix',
    bucket: 'dosvit-production-objects',
    prefix: `originals/${municipalityId}/`,
  },
  cutover: { strategy: 'short-write-freeze', maximumFreezeMinutes: 30 },
} as const

const bytes = (value: string): Uint8Array => new TextEncoder().encode(value)

const objectClient = (
  initial: Readonly<Record<string, Uint8Array>>,
): {
  readonly client: MunicipalityCandidateObjectConditionalDeleteClient
  readonly objects: Map<string, Uint8Array>
} => {
  const objects = new Map(Object.entries(initial))
  return {
    objects,
    client: {
      assertConditionalDeleteSupported: async () => undefined,
      listPage: async (prefix, cursor) => {
        if (cursor !== null) throw new Error('unexpected cursor')
        return {
          items: [...objects]
            .filter(([key]) => key.startsWith(prefix))
            .sort(([left], [right]) => left.localeCompare(right))
            .map(([objectKey, value]) => ({
              objectKey,
              byteSize: value.byteLength,
            })),
          nextCursor: null,
        }
      },
      head: async (objectKey) => {
        const value = objects.get(objectKey)
        return value
          ? {
              byteSize: value.byteLength,
              mediaType: 'application/octet-stream',
            }
          : null
      },
      read: async (objectKey, maximumBytes) => {
        const value = objects.get(objectKey)
        if (!value) return null
        if (value.byteLength > maximumBytes) throw new Error('object too large')
        return value
      },
      readStable: async (objectKey, maximumBytes) => {
        const value = objects.get(objectKey)
        if (!value) return null
        if (value.byteLength > maximumBytes) throw new Error('object too large')
        return {
          bytes: value,
          etag: `"${createHash('sha256').update(value).digest('hex')}"`,
        }
      },
      deleteIfUnchanged: async (input) => {
        const value = objects.get(input.objectKey)
        if (!value) return 'missing'
        if (
          value.byteLength !== input.byteSize ||
          createHash('sha256').update(value).digest('hex') !== input.sha256
        ) {
          return 'changed'
        }
        objects.delete(input.objectKey)
        return 'deleted'
      },
    },
  }
}

const limits = {
  maximumBytes: 1_024 * 1_024,
  maximumObjectBytes: 1_024 * 1_024,
  maximumObjects: 100,
} as const

const guardChecksum = checksum('guard')
const guard = (): MunicipalityCandidateObjectResetGuard => ({
  withVerifiedReset: async (_input, reset) => reset({ guardChecksum }),
})
const attemptLease = (): MunicipalityFreshTargetAttemptLease => ({
  withImportAttempt: async (_input, run) => run(undefined as never),
  holdImportAttempt: vi.fn(async () => undefined),
  assertImportAttemptHeld: vi.fn(async () => undefined),
  releaseImportAttempt: vi.fn(async () => undefined),
  withResetAttempt: async (_input, reset) => reset(),
})

const inspect = (client: MunicipalityCandidateObjectConditionalDeleteClient) =>
  inspectMunicipalityCandidateObjectInventory({
    bundle,
    bundleChecksum: checksumMunicipalityFreshTargetBundle(bundle),
    client,
    ...limits,
  })

const confirmation = (inventory: Awaited<ReturnType<typeof inspect>>): string =>
  municipalityCandidateObjectResetConfirmation({
    municipalityId: bundle.municipalityId,
    bundleChecksum: checksumMunicipalityFreshTargetBundle(bundle),
    inventoryChecksum: inventory.inventoryChecksum,
  })

describe('guarded candidate object-prefix reset', () => {
  it('rejects an inserted key between bounded inventory passes', async () => {
    const firstKey = `${bundle.objectNamespace.prefix}one`
    const insertedKey = `${bundle.objectNamespace.prefix}two`
    const storage = objectClient({ [firstKey]: bytes('one') })
    let listing = 0
    const racing: MunicipalityCandidateObjectConditionalDeleteClient = {
      ...storage.client,
      listPage: async (prefix, cursor) => {
        listing += 1
        if (listing === 2) storage.objects.set(insertedKey, bytes('two'))
        return storage.client.listPage(prefix, cursor)
      },
    }

    await expect(inspect(racing)).rejects.toThrow(
      'changed between inventory passes',
    )
    expect(storage.objects.has(insertedKey)).toBe(true)
  })

  it('rejects a deleted key between bounded inventory passes', async () => {
    const key = `${bundle.objectNamespace.prefix}one`
    const storage = objectClient({ [key]: bytes('one') })
    let listing = 0
    const racing: MunicipalityCandidateObjectConditionalDeleteClient = {
      ...storage.client,
      listPage: async (prefix, cursor) => {
        listing += 1
        if (listing === 2) storage.objects.delete(key)
        return storage.client.listPage(prefix, cursor)
      },
    }

    await expect(inspect(racing)).rejects.toThrow(
      'changed between inventory passes',
    )
  })

  it('purges a failed partial copy, proves empty, and permits a corrected rerun', async () => {
    const firstKey = `${bundle.objectNamespace.prefix}documents/one.pdf`
    const secondKey = `${bundle.objectNamespace.prefix}news/two.jpg`
    const storage = objectClient({
      [firstKey]: bytes('partial-one'),
      [secondKey]: bytes('partial-two'),
    })
    const inventory = await inspect(storage.client)

    const reset = await resetMunicipalityCandidateObjectPrefix({
      bundle,
      bundleChecksum: checksumMunicipalityFreshTargetBundle(bundle),
      inventory,
      confirmation: confirmation(inventory),
      authorization: { kind: 'unrouted-never-activated' },
      guard: guard(),
      attemptLease: attemptLease(),
      client: storage.client,
      limits,
    })

    expect(reset).toMatchObject({
      deletedObjectCount: 2,
      alreadyMissingObjectCount: 0,
      guardChecksum,
    })
    expect(storage.objects.size).toBe(0)
    expect((await inspect(storage.client)).inventoryChecksum).toBe(
      reset.emptyInventoryChecksum,
    )

    storage.objects.set(firstKey, bytes('corrected-final-object'))
    const corrected = await inspect(storage.client)
    expect(corrected.objects).toMatchObject([
      { objectKey: firstKey, byteSize: 22 },
    ])
    expect(corrected.inventoryChecksum).not.toBe(
      reset.authorizedInventoryChecksum,
    )
  })

  it('supports an interrupted-reset retry only when the remaining prefix is an exact subset', async () => {
    const firstKey = `${bundle.objectNamespace.prefix}one`
    const secondKey = `${bundle.objectNamespace.prefix}two`
    const storage = objectClient({
      [firstKey]: bytes('one'),
      [secondKey]: bytes('two'),
    })
    const inventory = await inspect(storage.client)
    storage.objects.delete(firstKey)

    const reset = await resetMunicipalityCandidateObjectPrefix({
      bundle,
      bundleChecksum: checksumMunicipalityFreshTargetBundle(bundle),
      inventory,
      confirmation: confirmation(inventory),
      authorization: { kind: 'unrouted-never-activated' },
      guard: guard(),
      attemptLease: attemptLease(),
      client: storage.client,
      limits,
    })

    expect(reset.deletedObjectCount).toBe(1)
    expect(reset.alreadyMissingObjectCount).toBe(1)
    expect(storage.objects.size).toBe(0)
  })

  it('stops conditional deletion when the reset lease is cancelled', async () => {
    const firstKey = `${bundle.objectNamespace.prefix}one`
    const secondKey = `${bundle.objectNamespace.prefix}two`
    const storage = objectClient({
      [firstKey]: bytes('one'),
      [secondKey]: bytes('two'),
    })
    const inventory = await inspect(storage.client)
    const controller = new AbortController()
    const cancellingClient: MunicipalityCandidateObjectConditionalDeleteClient =
      {
        ...storage.client,
        deleteIfUnchanged: async (input) => {
          const result = await storage.client.deleteIfUnchanged(input)
          controller.abort()
          return result
        },
      }
    const lease: MunicipalityFreshTargetAttemptLease = {
      ...attemptLease(),
      withResetAttempt: async (_input, reset) => reset(controller.signal),
    }

    await expect(
      resetMunicipalityCandidateObjectPrefix({
        bundle,
        bundleChecksum: checksumMunicipalityFreshTargetBundle(bundle),
        inventory,
        confirmation: confirmation(inventory),
        authorization: { kind: 'unrouted-never-activated' },
        guard: guard(),
        attemptLease: lease,
        client: cancellingClient,
        limits,
      }),
    ).rejects.toThrow('reset was cancelled')
    expect(storage.objects.has(firstKey)).toBe(false)
    expect(storage.objects.has(secondKey)).toBe(true)
  })

  it('refuses changed or newly introduced content without deleting it', async () => {
    const key = `${bundle.objectNamespace.prefix}one`
    const storage = objectClient({ [key]: bytes('reviewed') })
    const inventory = await inspect(storage.client)
    storage.objects.set(key, bytes('tampered'))

    await expect(
      resetMunicipalityCandidateObjectPrefix({
        bundle,
        bundleChecksum: checksumMunicipalityFreshTargetBundle(bundle),
        inventory,
        confirmation: confirmation(inventory),
        authorization: { kind: 'unrouted-never-activated' },
        guard: guard(),
        attemptLease: attemptLease(),
        client: storage.client,
        limits,
      }),
    ).rejects.toThrow('outside its exact reset inventory')
    expect(storage.objects.get(key)).toEqual(bytes('tampered'))
  })

  it('does not inspect or delete objects when routing proof is refused', async () => {
    const key = `${bundle.objectNamespace.prefix}one`
    const storage = objectClient({ [key]: bytes('reviewed') })
    const inventory = await inspect(storage.client)
    const refusingGuard: MunicipalityCandidateObjectResetGuard = {
      withVerifiedReset: async () => {
        throw new Error('candidate was write-opened')
      },
    }

    await expect(
      resetMunicipalityCandidateObjectPrefix({
        bundle,
        bundleChecksum: checksumMunicipalityFreshTargetBundle(bundle),
        inventory,
        confirmation: confirmation(inventory),
        authorization: { kind: 'unrouted-never-activated' },
        guard: refusingGuard,
        attemptLease: attemptLease(),
        client: storage.client,
        limits,
      }),
    ).rejects.toThrow('candidate was write-opened')
    expect(storage.objects.has(key)).toBe(true)
  })

  it('fails closed before deletion when the endpoint cannot prove If-Match support', async () => {
    const key = `${bundle.objectNamespace.prefix}one`
    const storage = objectClient({ [key]: bytes('reviewed') })
    const inventory = await inspect(storage.client)
    const deleteIfUnchanged = vi.fn(storage.client.deleteIfUnchanged)
    const unsupported: MunicipalityCandidateObjectConditionalDeleteClient = {
      ...storage.client,
      assertConditionalDeleteSupported: async () => {
        throw new Error('S3 endpoint ignores If-Match')
      },
      deleteIfUnchanged,
    }

    await expect(
      resetMunicipalityCandidateObjectPrefix({
        bundle,
        bundleChecksum: checksumMunicipalityFreshTargetBundle(bundle),
        inventory,
        confirmation: confirmation(inventory),
        authorization: { kind: 'unrouted-never-activated' },
        guard: guard(),
        attemptLease: attemptLease(),
        client: unsupported,
        limits,
      }),
    ).rejects.toThrow('ignores If-Match')
    expect(deleteIfUnchanged).not.toHaveBeenCalled()
    expect(storage.objects.get(key)).toEqual(bytes('reviewed'))
  })

  it('refuses a confirmation for another inventory without touching objects', async () => {
    const key = `${bundle.objectNamespace.prefix}one`
    const storage = objectClient({ [key]: bytes('reviewed') })
    const inventory = await inspect(storage.client)

    await expect(
      resetMunicipalityCandidateObjectPrefix({
        bundle,
        bundleChecksum: checksumMunicipalityFreshTargetBundle(bundle),
        inventory,
        confirmation: municipalityCandidateObjectResetConfirmation({
          municipalityId: bundle.municipalityId,
          bundleChecksum: checksumMunicipalityFreshTargetBundle(bundle),
          inventoryChecksum: checksum('another-inventory'),
        }),
        authorization: { kind: 'unrouted-never-activated' },
        guard: guard(),
        attemptLease: attemptLease(),
        client: storage.client,
        limits,
      }),
    ).rejects.toThrow('lacks its exact')
    expect(storage.objects.get(key)).toEqual(bytes('reviewed'))
  })

  it('refuses a validly rechecksummed artifact changed after confirmation', async () => {
    const key = `${bundle.objectNamespace.prefix}one`
    const storage = objectClient({ [key]: bytes('reviewed') })
    const inventory = await inspect(storage.client)
    const { inventoryChecksum: _checksum, ...originalPayload } = inventory
    const changedPayload = {
      ...originalPayload,
      objects: inventory.objects.map((object) => ({
        ...object,
        sha256: checksum('changed-artifact-content'),
      })),
    }
    const changedInventory = {
      ...changedPayload,
      inventoryChecksum:
        checksumMunicipalityCandidateObjectInventoryPayload(changedPayload),
    }

    await expect(
      resetMunicipalityCandidateObjectPrefix({
        bundle,
        bundleChecksum: checksumMunicipalityFreshTargetBundle(bundle),
        inventory: changedInventory,
        confirmation: confirmation(inventory),
        authorization: { kind: 'unrouted-never-activated' },
        guard: guard(),
        attemptLease: attemptLease(),
        client: storage.client,
        limits,
      }),
    ).rejects.toThrow('lacks its exact')
    expect(storage.objects.get(key)).toEqual(bytes('reviewed'))
  })
})
