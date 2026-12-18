import { linksContract } from '@dosvit/contracts/links'
import { implement, ORPCError } from '@orpc/server'

import { linksFeatureDefinition } from '../definition'
import type { LinksServerContext } from './context'
import type {
  LinksMutation,
  LinksMutationResult,
  LinksRemoveResult,
} from './repository'

const os = implement(linksContract).$context<LinksServerContext>()

const assertFeatureEnabled = (context: LinksServerContext): void => {
  if (
    context.municipality.enabledFeatureKeys.includes(linksFeatureDefinition.key)
  ) {
    return
  }
  throw new ORPCError('NOT_FOUND', {
    message: 'Links is not enabled for this municipality.',
  })
}

const assertPermission = (
  context: LinksServerContext,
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

const createMutation = (context: LinksServerContext): LinksMutation => {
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

const returnSavedLink = (
  result: LinksMutationResult,
): Extract<LinksMutationResult, { readonly kind: 'saved' }>['link'] => {
  switch (result.kind) {
    case 'saved':
      return result.link
    case 'not-found':
      throw new ORPCError('NOT_FOUND', {
        message: 'Link was not found.',
      })
  }
}

const returnRemovedLink = (
  result: LinksRemoveResult,
): { readonly id: string } => {
  switch (result.kind) {
    case 'removed':
      return { id: result.id }
    case 'not-found':
      throw new ORPCError('NOT_FOUND', {
        message: 'Link was not found.',
      })
  }
}

const listPublic = os.list.handler(async ({ context }) => {
  assertFeatureEnabled(context)
  return context.linksRepository.listPublic()
})

const listAdmin = os.admin.list.handler(async ({ context }) => {
  assertFeatureEnabled(context)
  assertPermission(context, linksFeatureDefinition.permissions.read)
  return context.linksRepository.listAdmin()
})

const createAdmin = os.admin.create.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, linksFeatureDefinition.permissions.write)
  return context.linksRepository.create(input, createMutation(context))
})

const updateAdmin = os.admin.update.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, linksFeatureDefinition.permissions.write)
  const { id, ...content } = input
  return returnSavedLink(
    await context.linksRepository.update(id, content, createMutation(context)),
  )
})

const setActiveAdmin = os.admin.setActive.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, linksFeatureDefinition.permissions.write)
    return returnSavedLink(
      await context.linksRepository.setActive(
        input.id,
        input.isActive,
        createMutation(context),
      ),
    )
  },
)

const removeAdmin = os.admin.remove.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, linksFeatureDefinition.permissions.write)
  return returnRemovedLink(
    await context.linksRepository.remove(input.id, createMutation(context)),
  )
})

export const linksRouter = os.router({
  list: listPublic,
  admin: {
    list: listAdmin,
    create: createAdmin,
    update: updateAdmin,
    setActive: setActiveAdmin,
    remove: removeAdmin,
  },
})
