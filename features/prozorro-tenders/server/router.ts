import { prozorroTendersContract } from '@dosvit/contracts/prozorro-tenders'
import { implement, ORPCError } from '@orpc/server'

import { prozorroTendersFeatureDefinition } from '../definition'
import type { ProzorroTendersServerContext } from './context'
import type { ProzorroSettingsMutation } from './model'

const os = implement(
  prozorroTendersContract,
).$context<ProzorroTendersServerContext>()

const assertFeatureEnabled = (context: ProzorroTendersServerContext): void => {
  if (
    !context.municipality.enabledFeatureKeys.includes(
      prozorroTendersFeatureDefinition.key,
    )
  ) {
    throw new ORPCError('NOT_FOUND', {
      message: 'Prozorro Tenders is unavailable.',
    })
  }
}

const assertPermission = (
  context: ProzorroTendersServerContext,
  permission: string,
): void => {
  if (!context.actor) {
    throw new ORPCError('UNAUTHORIZED')
  }
  const belongsToMunicipality =
    context.municipality.organizationId !== null &&
    context.actor.organizationId === context.municipality.organizationId
  if (!belongsToMunicipality || !context.actor.scopes.includes(permission)) {
    throw new ORPCError('FORBIDDEN', {
      message: `Permission ${permission} is required.`,
    })
  }
}

const settingsMutation = (
  context: ProzorroTendersServerContext,
): ProzorroSettingsMutation => {
  if (!context.actor) {
    throw new ORPCError('UNAUTHORIZED')
  }
  return {
    actor: {
      id: context.actor.actorId,
      municipalityId: context.municipality.id,
      subject: context.actor.subject,
      organizationId: context.actor.organizationId,
      displayName: context.actor.displayName,
    },
    requestId: context.requestId,
    occurredAt: context.now,
  }
}

export const prozorroTendersRouter = os.router({
  public: {
    list: os.public.list.handler(async ({ context, input }) => {
      assertFeatureEnabled(context)
      return context.prozorroTendersRepository.listPublic(input)
    }),
    facets: os.public.facets.handler(async ({ context }) => {
      assertFeatureEnabled(context)
      return context.prozorroTendersRepository.publicFacets()
    }),
    statistics: os.public.statistics.handler(async ({ context, input }) => {
      assertFeatureEnabled(context)
      return context.prozorroTendersRepository.publicStatistics(input)
    }),
  },
  admin: {
    overview: os.admin.overview.handler(async ({ context }) => {
      assertFeatureEnabled(context)
      assertPermission(
        context,
        prozorroTendersFeatureDefinition.permissions.readAdmin,
      )
      return context.prozorroTendersRepository.adminOverview()
    }),
    updateSettings: os.admin.updateSettings.handler(
      async ({ context, input }) => {
        assertFeatureEnabled(context)
        assertPermission(
          context,
          prozorroTendersFeatureDefinition.permissions.configure,
        )
        const result = await context.prozorroTendersRepository.updateSettings(
          input.expectedRevision,
          input.relatedDocumentsTagId,
          settingsMutation(context),
        )
        if (result.kind === 'revision-conflict') {
          throw new ORPCError('CONFLICT', {
            message: 'Prozorro Tenders settings changed concurrently.',
          })
        }
        return result.settings
      },
    ),
  },
})
