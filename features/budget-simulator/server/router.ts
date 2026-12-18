import { budgetSimulatorContract } from '@dosvit/contracts/budget-simulator'
import { implement, ORPCError } from '@orpc/server'

import { budgetSimulatorFeatureDefinition } from '../definition'
import type { BudgetSimulatorServerContext } from './context'
import type { BudgetSimulatorMutation } from './repository'

const os = implement(
  budgetSimulatorContract,
).$context<BudgetSimulatorServerContext>()

const assertFeatureEnabled = (context: BudgetSimulatorServerContext): void => {
  if (
    context.municipality.enabledFeatureKeys.includes(
      budgetSimulatorFeatureDefinition.key,
    )
  ) {
    return
  }
  throw new ORPCError('NOT_FOUND', {
    message: 'Budget Simulator is unavailable.',
  })
}

const assertPermission = (
  context: BudgetSimulatorServerContext,
  permission: string,
): void => {
  if (!context.actor) {
    throw new ORPCError('UNAUTHORIZED')
  }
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
  context: BudgetSimulatorServerContext,
): BudgetSimulatorMutation => {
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

export const budgetSimulatorRouter = os.router({
  public: {
    page: os.public.page.handler(async ({ context }) => {
      assertFeatureEnabled(context)
      return context.budgetSimulatorRepository.page()
    }),
  },
  admin: {
    overview: os.admin.overview.handler(async ({ context }) => {
      assertFeatureEnabled(context)
      assertPermission(
        context,
        budgetSimulatorFeatureDefinition.permissions.read,
      )
      return context.budgetSimulatorRepository.page()
    }),
    updateSettings: os.admin.updateSettings.handler(
      async ({ context, input }) => {
        assertFeatureEnabled(context)
        assertPermission(
          context,
          budgetSimulatorFeatureDefinition.permissions.write,
        )
        const result = await context.budgetSimulatorRepository.updateSettings(
          input,
          createMutation(context),
        )
        if (result.kind === 'revision-conflict') {
          throw new ORPCError('CONFLICT', {
            message: 'Budget Simulator settings changed concurrently.',
          })
        }
        return result.value
      },
    ),
  },
})
