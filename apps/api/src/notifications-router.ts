import {
  notificationManagementPermission,
  notificationsContract,
} from '@dosvit/contracts/notifications'
import type {
  NotificationAdministrationMutation,
  NotificationAdministrationRepository,
} from '@dosvit/notification-delivery/administration'
import { implement, ORPCError } from '@orpc/server'

import type { Context } from './context'

const os = implement(notificationsContract).$context<Context>()

const authorize = (context: Context): NotificationAdministrationRepository => {
  const actor = context.actor
  if (!actor) throw new ORPCError('UNAUTHORIZED')
  if (
    context.municipality.organizationId === null ||
    actor.organizationId !== context.municipality.organizationId ||
    !actor.scopes.includes(notificationManagementPermission)
  ) {
    throw new ORPCError('FORBIDDEN')
  }
  if (!context.notificationAdministrationRepository) {
    throw new ORPCError('SERVICE_UNAVAILABLE')
  }
  if (
    context.notificationAdministrationRepository.municipalityId !==
    context.municipality.id
  ) {
    throw new ORPCError('SERVICE_UNAVAILABLE')
  }
  return context.notificationAdministrationRepository
}

const createMutation = (
  context: Context,
): NotificationAdministrationMutation => {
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

const requireRequest = async (
  repository: NotificationAdministrationRepository,
  requestId: string,
) => {
  const request = await repository.findRequest(requestId)
  if (!request) throw new ORPCError('NOT_FOUND')
  return request
}

const requireSuppression = async (
  repository: NotificationAdministrationRepository,
  suppressionId: string,
) => {
  const suppression = await repository.findSuppression(suppressionId)
  if (!suppression) throw new ORPCError('NOT_FOUND')
  return suppression
}

export const notificationsRouter = os.router({
  listRequests: os.listRequests.handler(({ context, input }) =>
    authorize(context).listRequests(input),
  ),

  getRequest: os.getRequest.handler(async ({ context, input }) =>
    requireRequest(authorize(context), input.requestId),
  ),

  retryRequest: os.retryRequest.handler(async ({ context, input }) => {
    const repository = authorize(context)
    await requireRequest(repository, input.requestId)
    if (
      !(await repository.retryRequest(input.requestId, createMutation(context)))
    ) {
      throw new ORPCError('CONFLICT')
    }
    return { success: true as const }
  }),

  cancelRequest: os.cancelRequest.handler(async ({ context, input }) => {
    const repository = authorize(context)
    await requireRequest(repository, input.requestId)
    if (
      !(await repository.cancelRequest(
        input.requestId,
        createMutation(context),
      ))
    ) {
      throw new ORPCError('CONFLICT')
    }
    return { success: true as const }
  }),

  listSuppressions: os.listSuppressions.handler(({ context, input }) =>
    authorize(context).listSuppressions(input),
  ),

  createSuppression: os.createSuppression.handler(
    async ({ context, input }) => {
      const repository = authorize(context)
      const result = await repository.createSuppression(
        input,
        createMutation(context),
      )
      if (result.kind === 'conflict') throw new ORPCError('CONFLICT')
      return result.suppression
    },
  ),

  liftSuppression: os.liftSuppression.handler(async ({ context, input }) => {
    const repository = authorize(context)
    const suppression = await requireSuppression(
      repository,
      input.suppressionId,
    )
    if (suppression.liftedAt !== null) throw new ORPCError('CONFLICT')
    if (
      !(await repository.liftSuppression(
        input.suppressionId,
        createMutation(context),
      ))
    ) {
      throw new ORPCError('CONFLICT')
    }
    return { success: true as const }
  }),
})
