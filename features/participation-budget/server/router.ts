import { participationBudgetContract } from '@dosvit/contracts/participation-budget'
import { implement, ORPCError } from '@orpc/server'

import { participationBudgetFeatureDefinition } from '../definition'
import type { ParticipationBudgetServerContext } from './context'
import type { ParticipationBudgetMutation } from './repository'

const os = implement(
  participationBudgetContract,
).$context<ParticipationBudgetServerContext>()

const assertFeatureEnabled = (
  context: ParticipationBudgetServerContext,
): void => {
  if (
    context.municipality.enabledFeatureKeys.includes(
      participationBudgetFeatureDefinition.key,
    )
  ) {
    return
  }
  throw new ORPCError('NOT_FOUND', {
    message: 'Participation Budget is unavailable.',
  })
}

const assertPermission = (
  context: ParticipationBudgetServerContext,
  permission: string,
): void => {
  if (!context.actor) throw new ORPCError('UNAUTHORIZED')
  const sameOrganization =
    context.municipality.organizationId !== null &&
    context.actor.organizationId === context.municipality.organizationId
  if (!sameOrganization || !context.actor.scopes.includes(permission)) {
    throw new ORPCError('FORBIDDEN', {
      message: `Permission ${permission} is required.`,
    })
  }
}

const createMutation = (
  context: ParticipationBudgetServerContext,
): ParticipationBudgetMutation => {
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

export const participationBudgetRouter = os.router({
  public: {
    page: os.public.page.handler(async ({ context }) => {
      assertFeatureEnabled(context)
      return context.participationBudgetRepository.page()
    }),
  },
  admin: {
    overview: os.admin.overview.handler(async ({ context }) => {
      assertFeatureEnabled(context)
      assertPermission(
        context,
        participationBudgetFeatureDefinition.permissions.read,
      )
      return context.participationBudgetRepository.page()
    }),
    updateSettings: os.admin.updateSettings.handler(
      async ({ context, input }) => {
        assertFeatureEnabled(context)
        assertPermission(
          context,
          participationBudgetFeatureDefinition.permissions.write,
        )
        const result =
          await context.participationBudgetRepository.updateSettings(
            input,
            createMutation(context),
          )
        if (result.kind === 'revision-conflict') {
          throw new ORPCError('CONFLICT', {
            message: 'Participation Budget settings changed concurrently.',
          })
        }
        return result.value
      },
    ),
  },
})
