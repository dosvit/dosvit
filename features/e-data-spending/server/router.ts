import { eDataSpendingContract } from '@dosvit/contracts/e-data-spending'
import { implement, ORPCError } from '@orpc/server'

import { eDataSpendingFeatureDefinition } from '../definition'
import type { EDataSpendingServerContext } from './context'
import type { EDataSpendingAboutMutation } from './model'
import { updateEDataSpendingAbout } from './use-cases'

const os = implement(
  eDataSpendingContract,
).$context<EDataSpendingServerContext>()

const assertFeatureEnabled = (context: EDataSpendingServerContext): void => {
  if (
    !context.municipality.enabledFeatureKeys.includes(
      eDataSpendingFeatureDefinition.key,
    )
  ) {
    throw new ORPCError('NOT_FOUND', {
      message: 'E-data Spending is unavailable.',
    })
  }
}

const assertPermission = (
  context: EDataSpendingServerContext,
  permission: string,
): void => {
  if (!context.actor) throw new ORPCError('UNAUTHORIZED')
  const belongsToMunicipality =
    context.municipality.organizationId !== null &&
    context.actor.organizationId === context.municipality.organizationId
  if (!belongsToMunicipality || !context.actor.scopes.includes(permission)) {
    throw new ORPCError('FORBIDDEN', {
      message: `Permission ${permission} is required.`,
    })
  }
}

const aboutMutation = (
  context: EDataSpendingServerContext,
): EDataSpendingAboutMutation => {
  if (!context.actor) throw new ORPCError('UNAUTHORIZED')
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

const readPolicy = (context: EDataSpendingServerContext) => ({
  now: context.now,
  staleAfterMilliseconds: context.eDataSpendingFreshnessWindowMilliseconds,
})

export const eDataSpendingRouter = os.router({
  public: {
    listTransactions: os.public.listTransactions.handler(
      async ({ context, input }) => {
        assertFeatureEnabled(context)
        return context.eDataSpendingRepository.listTransactions(
          input,
          readPolicy(context),
        )
      },
    ),
    transactionFacets: os.public.transactionFacets.handler(
      async ({ context }) => {
        assertFeatureEnabled(context)
        return context.eDataSpendingRepository.transactionFacets()
      },
    ),
    listContracts: os.public.listContracts.handler(
      async ({ context, input }) => {
        assertFeatureEnabled(context)
        return context.eDataSpendingRepository.listContracts(
          input,
          readPolicy(context),
        )
      },
    ),
    contractFacets: os.public.contractFacets.handler(async ({ context }) => {
      assertFeatureEnabled(context)
      return context.eDataSpendingRepository.contractFacets()
    }),
    about: os.public.about.handler(async ({ context }) => {
      assertFeatureEnabled(context)
      return context.eDataSpendingRepository.getAbout()
    }),
  },
  admin: {
    overview: os.admin.overview.handler(async ({ context }) => {
      assertFeatureEnabled(context)
      assertPermission(
        context,
        eDataSpendingFeatureDefinition.permissions.readAdmin,
      )
      return context.eDataSpendingRepository.adminOverview(readPolicy(context))
    }),
    getAbout: os.admin.getAbout.handler(async ({ context }) => {
      assertFeatureEnabled(context)
      assertPermission(
        context,
        eDataSpendingFeatureDefinition.permissions.readAdmin,
      )
      return context.eDataSpendingRepository.getAbout()
    }),
    updateAbout: os.admin.updateAbout.handler(async ({ context, input }) => {
      assertFeatureEnabled(context)
      assertPermission(
        context,
        eDataSpendingFeatureDefinition.permissions.configure,
      )
      const result = await updateEDataSpendingAbout({
        repository: context.eDataSpendingRepository,
        expectedRevision: input.expectedRevision,
        document: input.document,
        mutation: aboutMutation(context),
      })
      if (result.kind === 'revision-conflict') {
        throw new ORPCError('CONFLICT', {
          message: 'E-data Spending About changed concurrently.',
        })
      }
      return result.about
    }),
    requestSync: os.admin.requestSync.handler(async ({ context, input }) => {
      assertFeatureEnabled(context)
      assertPermission(
        context,
        eDataSpendingFeatureDefinition.permissions.synchronize,
      )
      if (!context.eDataSpendingSyncPublisher) {
        throw new ORPCError('SERVICE_UNAVAILABLE', {
          message: 'E-data Spending synchronization is not configured.',
        })
      }
      await context.eDataSpendingSyncPublisher.requestSync({
        municipalityId: context.municipality.id,
        sourceKind: input.sourceKind,
        idempotencyKey: context.requestId,
      })
      return { queued: true as const, sourceKind: input.sourceKind }
    }),
  },
})
