import { contract } from '@dosvit/contracts'
import {
  platformFeatureManagementPermission,
  platformOperatorPermission,
} from '@dosvit/contracts/platform'
import { implement, ORPCError } from '@orpc/server'

import type { Context } from './context'

const os = implement(contract.platform).$context<Context>()

const assertFeatureManagementPermission = (context: Context): void => {
  if (!context.actor) {
    throw new ORPCError('UNAUTHORIZED')
  }

  const sameOrganization =
    context.municipality.organizationId !== null &&
    context.actor.organizationId === context.municipality.organizationId
  const hasPermission = context.actor.scopes.includes(
    platformFeatureManagementPermission,
  )
  if (!sameOrganization || !hasPermission) {
    throw new ORPCError('FORBIDDEN', {
      message: 'Municipality feature management permission is required.',
    })
  }
}

const requirePlatformOperator = (context: Context) => {
  const actor = context.actor
  if (!actor) throw new ORPCError('UNAUTHORIZED')
  const hasPlatformAuthorization =
    context.municipality.organizationId !== null &&
    actor.organizationId === context.municipality.organizationId &&
    actor.authorizationKind === 'platform' &&
    actor.scopes.includes(platformOperatorPermission)
  if (!hasPlatformAuthorization) {
    throw new ORPCError('FORBIDDEN', {
      message: 'Platform operator permission is required.',
    })
  }
  return actor
}

const operatorMutation = (
  context: Context,
  actor: NonNullable<Context['actor']>,
) => ({
  actor: {
    id: actor.actorId,
    subject: actor.subject,
    organizationId: actor.organizationId,
    displayName: actor.displayName,
  },
  requestId: context.requestId,
  occurredAt: context.now,
})

const unwrapAdministrationMutation = <Value>(
  result:
    | { readonly kind: 'updated'; readonly value: Value }
    | { readonly kind: 'not-found' }
    | { readonly kind: 'conflict' }
    | { readonly kind: 'invalid-reference' },
): Value => {
  if (result.kind === 'not-found') {
    throw new ORPCError('NOT_FOUND', {
      message: 'The platform registry record was not found.',
    })
  }
  if (result.kind === 'conflict') {
    throw new ORPCError('CONFLICT', {
      message: 'The platform registry record changed or is no longer unique.',
    })
  }
  if (result.kind === 'invalid-reference') {
    throw new ORPCError('BAD_REQUEST', {
      message: 'The geography reference is invalid.',
    })
  }
  return result.value
}

const unwrapDatabaseRegistration = (
  result: Awaited<
    ReturnType<Context['platformAdministrationRepository']['registerDatabase']>
  >,
) => {
  if (result.kind === 'not-found') {
    throw new ORPCError('NOT_FOUND', {
      message: 'The platform registry record was not found.',
    })
  }
  if (result.kind === 'conflict') {
    throw new ORPCError('CONFLICT', {
      message: 'A different tenant database target is already registered.',
    })
  }
  if (result.kind === 'invalid-database-target') {
    throw new ORPCError('BAD_REQUEST', {
      message: 'The tenant database target is unsafe.',
    })
  }
  return { outcome: result.kind, municipality: result.value }
}

const bootstrap = os.bootstrap.handler(({ context }) => {
  const municipality = context.municipality

  return {
    municipality: {
      id: municipality.id,
      key: municipality.key,
      name: municipality.name,
      shortName: municipality.shortName,
      regionName: municipality.regionName,
      timezone: municipality.timezone,
      locale: municipality.locale,
      theme: municipality.theme,
      hostname: municipality.hostname,
      organizationId: municipality.organizationId,
      branding: municipality.branding,
    },
    navigation: {
      menuEnabled: municipality.menuEnabled,
      defaultFeatureKey: municipality.defaultFeatureKey,
      enabledFeatures: municipality.enabledFeatures.map((feature) => ({
        key: feature.key,
        navigationEnabled: feature.navigationEnabled,
        navigationOrder: feature.navigationOrder,
        adminNavigationEnabled: feature.adminNavigationEnabled ?? false,
        extendedNavigationEnabled: feature.extendedNavigationEnabled ?? false,
        extendedNavigationOrder: feature.extendedNavigationOrder ?? null,
      })),
    },
  }
})

const geography = os.geography.handler(({ context }) => ({
  territorialUnits: context.coreProjection.territorialUnits.map((unit) => ({
    id: unit.id,
    label: unit.name,
    kind: unit.kind,
  })),
}))

const legacyRedirect = os.legacyRedirect.handler(
  async ({ context, input }) => ({
    redirect: await context.municipalityLegacyRouteRepository.find(
      input.fromPath,
    ),
  }),
)

const listFeatures = os.features.list.handler(async ({ context }) => {
  assertFeatureManagementPermission(context)
  return context.municipalityFeatureRepository.list()
})

const setFeatureEnabled = os.features.setEnabled.handler(
  async ({ context, input }) => {
    assertFeatureManagementPermission(context)
    if (!context.actor) {
      throw new ORPCError('UNAUTHORIZED')
    }

    const result = await context.municipalityFeatureRepository.setEnabled(
      input,
      {
        actor: {
          id: context.actor.actorId,
          subject: context.actor.subject,
          organizationId: context.actor.organizationId,
          displayName: context.actor.displayName,
        },
        requestId: context.requestId,
        occurredAt: context.now,
      },
    )
    if (result.kind === 'feature-unavailable') {
      throw new ORPCError('NOT_FOUND', {
        message: 'The compiled feature is unavailable.',
      })
    }
    if (result.kind === 'revision-conflict') {
      throw new ORPCError('CONFLICT', {
        message: 'Feature state changed concurrently. Reload and try again.',
      })
    }
    if (result.kind === 'last-enabled-feature') {
      throw new ORPCError('CONFLICT', {
        message: 'The last enabled feature cannot be disabled.',
      })
    }

    if (result.kind === 'updated') {
      await context.municipalityFeaturePublisher?.requestFeatureChanged({
        municipalityId: context.municipality.id,
        requestId: context.requestId,
        featureKey: input.featureKey,
        enabled: input.enabled,
        occurredAt: context.now,
      })
    }
    return result.value
  },
)

const configureFeatureNavigation = os.features.configureNavigation.handler(
  async ({ context, input }) => {
    assertFeatureManagementPermission(context)
    if (!context.actor) {
      throw new ORPCError('UNAUTHORIZED')
    }

    const result =
      await context.municipalityFeatureRepository.configureNavigation(input, {
        actor: {
          id: context.actor.actorId,
          subject: context.actor.subject,
          organizationId: context.actor.organizationId,
          displayName: context.actor.displayName,
        },
        requestId: context.requestId,
        occurredAt: context.now,
      })
    if (result.kind === 'feature-unavailable') {
      throw new ORPCError('NOT_FOUND', {
        message: 'The compiled feature is unavailable.',
      })
    }
    if (result.kind === 'revision-conflict') {
      throw new ORPCError('CONFLICT', {
        message: 'Feature state changed concurrently. Reload and try again.',
      })
    }
    if (result.kind === 'disabled-feature-default') {
      throw new ORPCError('CONFLICT', {
        message: 'Enable the feature before making it the default.',
      })
    }

    return result.value
  },
)

const administrationList = os.administration.list.handler(
  ({ context, input }) => {
    requirePlatformOperator(context)
    return context.platformAdministrationRepository.list(input)
  },
)

const administrationGet = os.administration.get.handler(
  async ({ context, input }) => {
    requirePlatformOperator(context)
    const municipality = await context.platformAdministrationRepository.get(
      input.municipalityId,
    )
    if (!municipality) throw new ORPCError('NOT_FOUND')
    return municipality
  },
)

const administrationReferenceData = os.administration.referenceData.handler(
  ({ context }) => {
    requirePlatformOperator(context)
    return context.platformAdministrationRepository.referenceData()
  },
)

const administrationCreate = os.administration.create.handler(
  async ({ context, input }) => {
    const actor = requirePlatformOperator(context)
    return unwrapAdministrationMutation(
      await context.platformAdministrationRepository.create(
        input,
        operatorMutation(context, actor),
      ),
    )
  },
)

const administrationRegisterDatabase =
  os.administration.registerDatabase.handler(async ({ context, input }) => {
    const actor = requirePlatformOperator(context)
    return unwrapDatabaseRegistration(
      await context.platformAdministrationRepository.registerDatabase(
        input,
        operatorMutation(context, actor),
      ),
    )
  })

const administrationUpdate = os.administration.update.handler(
  async ({ context, input }) => {
    const actor = requirePlatformOperator(context)
    return unwrapAdministrationMutation(
      await context.platformAdministrationRepository.update(
        input,
        operatorMutation(context, actor),
      ),
    )
  },
)

const administrationUpdateDomains = os.administration.updateDomains.handler(
  async ({ context, input }) => {
    const actor = requirePlatformOperator(context)
    return unwrapAdministrationMutation(
      await context.platformAdministrationRepository.updateDomains(
        input,
        operatorMutation(context, actor),
      ),
    )
  },
)

const administrationUpdateBranding = os.administration.updateBranding.handler(
  async ({ context, input }) => {
    const actor = requirePlatformOperator(context)
    return unwrapAdministrationMutation(
      await context.platformAdministrationRepository.updateBranding(
        input,
        operatorMutation(context, actor),
      ),
    )
  },
)

const administrationUpdateGeography = os.administration.updateGeography.handler(
  async ({ context, input }) => {
    const actor = requirePlatformOperator(context)
    return unwrapAdministrationMutation(
      await context.platformAdministrationRepository.updateGeography(
        input,
        operatorMutation(context, actor),
      ),
    )
  },
)

const administrationUpsertTerritorialUnit =
  os.administration.upsertTerritorialUnit.handler(
    async ({ context, input }) => {
      const actor = requirePlatformOperator(context)
      return unwrapAdministrationMutation(
        await context.platformAdministrationRepository.upsertTerritorialUnit(
          input,
          operatorMutation(context, actor),
        ),
      )
    },
  )

const administrationRemoveTerritorialUnit =
  os.administration.removeTerritorialUnit.handler(
    async ({ context, input }) => {
      const actor = requirePlatformOperator(context)
      return unwrapAdministrationMutation(
        await context.platformAdministrationRepository.removeTerritorialUnit(
          input,
          operatorMutation(context, actor),
        ),
      )
    },
  )

export const platformRouter = os.router({
  bootstrap,
  geography,
  legacyRedirect,
  features: {
    configureNavigation: configureFeatureNavigation,
    list: listFeatures,
    setEnabled: setFeatureEnabled,
  },
  administration: {
    list: administrationList,
    get: administrationGet,
    referenceData: administrationReferenceData,
    create: administrationCreate,
    registerDatabase: administrationRegisterDatabase,
    update: administrationUpdate,
    updateDomains: administrationUpdateDomains,
    updateBranding: administrationUpdateBranding,
    updateGeography: administrationUpdateGeography,
    upsertTerritorialUnit: administrationUpsertTerritorialUnit,
    removeTerritorialUnit: administrationRemoveTerritorialUnit,
  },
})
