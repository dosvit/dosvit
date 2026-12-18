import {
  buildDatabaseUrl,
  loadLocalDatabaseConfig,
} from '@dosvit/database/local-config'
import { createLocalMunicipalityDatabaseRuntime } from '@dosvit/database/local-runtime'
import {
  municipalityFeatures,
  platformAuditEvents,
} from '@dosvit/database/platform-schema'
import type { MunicipalityFeatureConfigureNavigationInput } from '@dosvit/database/runtime'
import {
  testMunicipalityObrii,
  testMunicipalityVeselka,
} from '@dosvit/database/test-municipality-fleet'
import { and, eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-postgres'
import { Client } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const availableFeatureKeys = [
  'municipality-profile',
  'invest-projects',
] as const
const managedFeatureKey = 'invest-projects'
const config = loadLocalDatabaseConfig()
const runtime = createLocalMunicipalityDatabaseRuntime({
  applicationName: 'dosvit-platform-feature-integration',
})
const platformClient = new Client({
  connectionString: buildDatabaseUrl(config, config.platform),
  application_name: 'dosvit-platform-feature-audit-integration',
  connectionTimeoutMillis: 5_000,
})
const platform = drizzle({ client: platformClient, casing: 'snake_case' })

beforeAll(async () => {
  await platformClient.connect()
})

afterAll(async () => {
  await Promise.all([runtime.close(), platformClient.end()])
})

describe('platform feature administration persistence', () => {
  it('commits the toggle and audit atomically, detects stale writes, and restores the fixture', async () => {
    const original = await runtime.listMunicipalityFeatures(
      testMunicipalityVeselka.id,
      availableFeatureKeys,
    )
    const originalFeature = original.features.find(
      (feature) => feature.key === managedFeatureKey,
    )
    if (!originalFeature) {
      throw new Error('The fictional feature assignment is missing')
    }
    const desiredEnabled = !originalFeature.enabled
    const occurredAt = new Date('2026-08-01T09:30:00.000Z')
    const actor = {
      id: testMunicipalityVeselka.actor.id,
      subject: testMunicipalityVeselka.actor.subject,
      organizationId: testMunicipalityVeselka.logtoOrganizationId,
      displayName: testMunicipalityVeselka.actor.displayName,
    }

    await expect(
      runtime.setMunicipalityFeatureEnabled(
        testMunicipalityVeselka.id,
        testMunicipalityVeselka.logtoOrganizationId,
        availableFeatureKeys,
        {
          featureKey: managedFeatureKey,
          enabled: desiredEnabled,
          expectedRevision: originalFeature.revision,
        },
        {
          actor,
          requestId: 'x'.repeat(129),
          occurredAt,
        },
      ),
    ).rejects.toThrow()
    await expect(
      runtime.listMunicipalityFeatures(
        testMunicipalityVeselka.id,
        availableFeatureKeys,
      ),
    ).resolves.toEqual(original)

    const requestId = `feature-toggle-${crypto.randomUUID()}`
    const updated = await runtime.setMunicipalityFeatureEnabled(
      testMunicipalityVeselka.id,
      testMunicipalityVeselka.logtoOrganizationId,
      availableFeatureKeys,
      {
        featureKey: managedFeatureKey,
        enabled: desiredEnabled,
        expectedRevision: originalFeature.revision,
      },
      { actor, requestId, occurredAt },
    )

    try {
      expect(updated.kind).toBe('updated')
      if (updated.kind !== 'updated') {
        throw new Error('The fictional feature toggle was not committed')
      }
      const updatedFeature = updated.value.features.find(
        (feature) => feature.key === managedFeatureKey,
      )
      expect(updatedFeature).toMatchObject({
        enabled: desiredEnabled,
        navigationEnabled: originalFeature.navigationEnabled,
        navigationOrder: originalFeature.navigationOrder,
        revision: (originalFeature.revision ?? 0) + 1,
      })
      expect(updated.value.defaultFeatureKey).toBe(original.defaultFeatureKey)

      await expect(
        runtime.setMunicipalityFeatureEnabled(
          testMunicipalityVeselka.id,
          testMunicipalityVeselka.logtoOrganizationId,
          availableFeatureKeys,
          {
            featureKey: managedFeatureKey,
            enabled: originalFeature.enabled,
            expectedRevision: originalFeature.revision,
          },
          {
            actor,
            requestId: `stale-${crypto.randomUUID()}`,
            occurredAt,
          },
        ),
      ).resolves.toEqual({ kind: 'revision-conflict' })

      const auditRows = await platform
        .select()
        .from(platformAuditEvents)
        .where(eq(platformAuditEvents.requestId, requestId))
      expect(auditRows).toHaveLength(1)
      expect(auditRows[0]).toMatchObject({
        municipalityId: testMunicipalityVeselka.id,
        actorId: actor.id,
        actorSubject: actor.subject,
        actorOrganizationId: actor.organizationId,
        actorDisplayName: actor.displayName,
        requestId,
        action: 'municipality-feature.enabled-state.changed',
        targetFeatureKey: managedFeatureKey,
        details: {
          previousEnabled: originalFeature.enabled,
          enabled: desiredEnabled,
          previousDefaultFeatureKey: original.defaultFeatureKey,
          defaultFeatureKey: original.defaultFeatureKey,
          previousRevision: originalFeature.revision,
          revision: updatedFeature?.revision,
        },
        occurredAt,
      })
    } finally {
      if (updated.kind === 'updated') {
        const changedFeature = updated.value.features.find(
          (feature) => feature.key === managedFeatureKey,
        )
        await runtime.setMunicipalityFeatureEnabled(
          testMunicipalityVeselka.id,
          testMunicipalityVeselka.logtoOrganizationId,
          availableFeatureKeys,
          {
            featureKey: managedFeatureKey,
            enabled: originalFeature.enabled,
            expectedRevision: changedFeature?.revision ?? null,
          },
          {
            actor,
            requestId: `feature-toggle-restore-${crypto.randomUUID()}`,
            occurredAt: new Date('2026-08-01T09:31:00.000Z'),
          },
        )
      }
    }
  })

  it('atomically persists and audits tenant-scoped navigation configuration', async () => {
    const original = await runtime.listMunicipalityFeatures(
      testMunicipalityVeselka.id,
      availableFeatureKeys,
    )
    const otherMunicipalityBefore = await runtime.listMunicipalityFeatures(
      testMunicipalityObrii.id,
      availableFeatureKeys,
    )
    const originalFeature = original.features.find(
      (feature) => feature.key === managedFeatureKey,
    )
    if (!originalFeature) {
      throw new Error('The fictional feature assignment is missing')
    }

    const desiredExtendedNavigation = originalFeature.extendedNavigationEnabled
      ? {
          extendedNavigationEnabled: false as const,
          extendedNavigationOrder: null,
        }
      : {
          extendedNavigationEnabled: true as const,
          extendedNavigationOrder:
            (originalFeature.extendedNavigationOrder ??
              originalFeature.navigationOrder) + 1_000,
        }
    const desired = {
      featureKey: managedFeatureKey,
      navigationEnabled: !originalFeature.navigationEnabled,
      navigationOrder: originalFeature.navigationOrder + 1_000,
      adminNavigationEnabled: !originalFeature.adminNavigationEnabled,
      ...desiredExtendedNavigation,
      setAsDefault: false,
      expectedRevision: originalFeature.revision,
    } satisfies MunicipalityFeatureConfigureNavigationInput
    const occurredAt = new Date('2026-08-01T09:40:00.000Z')
    const actor = {
      id: testMunicipalityVeselka.actor.id,
      subject: testMunicipalityVeselka.actor.subject,
      organizationId: testMunicipalityVeselka.logtoOrganizationId,
      displayName: testMunicipalityVeselka.actor.displayName,
    }

    await expect(
      runtime.configureMunicipalityFeatureNavigation(
        testMunicipalityVeselka.id,
        testMunicipalityVeselka.logtoOrganizationId,
        availableFeatureKeys,
        desired,
        {
          actor,
          requestId: 'x'.repeat(129),
          occurredAt,
        },
      ),
    ).rejects.toThrow()
    await expect(
      runtime.listMunicipalityFeatures(
        testMunicipalityVeselka.id,
        availableFeatureKeys,
      ),
    ).resolves.toEqual(original)

    const crossTenantRequestId = `feature-navigation-cross-tenant-${crypto.randomUUID()}`
    await expect(
      runtime.configureMunicipalityFeatureNavigation(
        testMunicipalityVeselka.id,
        testMunicipalityVeselka.logtoOrganizationId,
        availableFeatureKeys,
        desired,
        {
          actor: {
            id: testMunicipalityObrii.actor.id,
            subject: testMunicipalityObrii.actor.subject,
            organizationId: testMunicipalityObrii.logtoOrganizationId,
            displayName: testMunicipalityObrii.actor.displayName,
          },
          requestId: crossTenantRequestId,
          occurredAt,
        },
      ),
    ).rejects.toThrow('another municipality')
    await expect(
      platform
        .select()
        .from(platformAuditEvents)
        .where(eq(platformAuditEvents.requestId, crossTenantRequestId)),
    ).resolves.toHaveLength(0)

    const requestId = `feature-navigation-${crypto.randomUUID()}`
    const updated = await runtime.configureMunicipalityFeatureNavigation(
      testMunicipalityVeselka.id,
      testMunicipalityVeselka.logtoOrganizationId,
      availableFeatureKeys,
      desired,
      { actor, requestId, occurredAt },
    )

    try {
      expect(updated.kind).toBe('updated')
      if (updated.kind !== 'updated') {
        throw new Error('The fictional navigation edit was not committed')
      }
      const updatedFeature = updated.value.features.find(
        (feature) => feature.key === managedFeatureKey,
      )
      expect(updatedFeature).toMatchObject({
        enabled: originalFeature.enabled,
        navigationEnabled: desired.navigationEnabled,
        navigationOrder: desired.navigationOrder,
        adminNavigationEnabled: desired.adminNavigationEnabled,
        extendedNavigationEnabled: desired.extendedNavigationEnabled,
        extendedNavigationOrder: desired.extendedNavigationOrder,
        revision: (originalFeature.revision ?? 0) + 1,
      })
      expect(updated.value.defaultFeatureKey).toBe(original.defaultFeatureKey)

      const [storedRows, auditRows] = await Promise.all([
        platform
          .select()
          .from(municipalityFeatures)
          .where(
            and(
              eq(
                municipalityFeatures.municipalityId,
                testMunicipalityVeselka.id,
              ),
              eq(municipalityFeatures.featureKey, managedFeatureKey),
            ),
          ),
        platform
          .select()
          .from(platformAuditEvents)
          .where(eq(platformAuditEvents.requestId, requestId)),
      ])
      expect(storedRows).toHaveLength(1)
      expect(storedRows[0]).toMatchObject({
        municipalityId: testMunicipalityVeselka.id,
        featureKey: managedFeatureKey,
        enabled: originalFeature.enabled,
        navigationEnabled: desired.navigationEnabled,
        navigationOrder: desired.navigationOrder,
        adminNavigationEnabled: desired.adminNavigationEnabled,
        extendedNavigationEnabled: desired.extendedNavigationEnabled,
        extendedNavigationOrder: desired.extendedNavigationOrder,
        revision: updatedFeature?.revision,
        updatedAt: occurredAt,
      })
      expect(auditRows).toHaveLength(1)
      expect(auditRows[0]).toMatchObject({
        municipalityId: testMunicipalityVeselka.id,
        actorId: actor.id,
        actorSubject: actor.subject,
        actorOrganizationId: actor.organizationId,
        actorDisplayName: actor.displayName,
        requestId,
        action: 'municipality-feature.navigation.changed',
        targetFeatureKey: managedFeatureKey,
        details: {
          enabled: originalFeature.enabled,
          previousNavigationEnabled: originalFeature.navigationEnabled,
          navigationEnabled: desired.navigationEnabled,
          previousNavigationOrder: originalFeature.navigationOrder,
          navigationOrder: desired.navigationOrder,
          previousAdminNavigationEnabled:
            originalFeature.adminNavigationEnabled,
          adminNavigationEnabled: desired.adminNavigationEnabled,
          previousExtendedNavigationEnabled:
            originalFeature.extendedNavigationEnabled,
          extendedNavigationEnabled: desired.extendedNavigationEnabled,
          previousExtendedNavigationOrder:
            originalFeature.extendedNavigationOrder,
          extendedNavigationOrder: desired.extendedNavigationOrder,
          previousDefaultFeatureKey: original.defaultFeatureKey,
          defaultFeatureKey: original.defaultFeatureKey,
          previousRevision: originalFeature.revision,
          revision: updatedFeature?.revision,
        },
        occurredAt,
      })

      await expect(
        runtime.configureMunicipalityFeatureNavigation(
          testMunicipalityVeselka.id,
          testMunicipalityVeselka.logtoOrganizationId,
          availableFeatureKeys,
          { ...desired, expectedRevision: originalFeature.revision },
          {
            actor,
            requestId: `feature-navigation-stale-${crypto.randomUUID()}`,
            occurredAt,
          },
        ),
      ).resolves.toEqual({ kind: 'revision-conflict' })
      await expect(
        runtime.configureMunicipalityFeatureNavigation(
          testMunicipalityVeselka.id,
          testMunicipalityVeselka.logtoOrganizationId,
          availableFeatureKeys,
          {
            ...desired,
            setAsDefault: true,
            expectedRevision: updatedFeature?.revision ?? null,
          },
          {
            actor,
            requestId: `feature-navigation-default-${crypto.randomUUID()}`,
            occurredAt,
          },
        ),
      ).resolves.toEqual({ kind: 'disabled-feature-default' })
      await expect(
        runtime.listMunicipalityFeatures(
          testMunicipalityObrii.id,
          availableFeatureKeys,
        ),
      ).resolves.toEqual(otherMunicipalityBefore)
    } finally {
      if (updated.kind === 'updated') {
        const changedFeature = updated.value.features.find(
          (feature) => feature.key === managedFeatureKey,
        )
        const originalExtendedNavigation =
          originalFeature.extendedNavigationEnabled
            ? {
                extendedNavigationEnabled: true as const,
                extendedNavigationOrder:
                  originalFeature.extendedNavigationOrder ??
                  originalFeature.navigationOrder,
              }
            : {
                extendedNavigationEnabled: false as const,
                extendedNavigationOrder: null,
              }
        await runtime.configureMunicipalityFeatureNavigation(
          testMunicipalityVeselka.id,
          testMunicipalityVeselka.logtoOrganizationId,
          availableFeatureKeys,
          {
            featureKey: managedFeatureKey,
            navigationEnabled: originalFeature.navigationEnabled,
            navigationOrder: originalFeature.navigationOrder,
            adminNavigationEnabled: originalFeature.adminNavigationEnabled,
            ...originalExtendedNavigation,
            setAsDefault: originalFeature.isDefault,
            expectedRevision: changedFeature?.revision ?? null,
          },
          {
            actor,
            requestId: `feature-navigation-restore-${crypto.randomUUID()}`,
            occurredAt: new Date('2026-08-01T09:41:00.000Z'),
          },
        )
      }
    }
  })
})
