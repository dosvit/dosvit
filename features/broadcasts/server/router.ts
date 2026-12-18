import {
  type BroadcastAdminVideo,
  type BroadcastVideoCreate,
  broadcastsContract,
} from '@dosvit/contracts/broadcasts'
import { sanitizeRichText } from '@dosvit/rich-text'
import { implement, ORPCError } from '@orpc/server'

import { broadcastsFeatureDefinition } from '../definition'
import type { BroadcastsServerContext } from './context'
import type {
  BroadcastsMutation,
  BroadcastVideoMutationResult,
  BroadcastVideoRemoveResult,
  PreparedBroadcastVideoWrite,
} from './repository'

const os = implement(broadcastsContract).$context<BroadcastsServerContext>()

const assertFeatureEnabled = (context: BroadcastsServerContext): void => {
  if (
    context.municipality.enabledFeatureKeys.includes(
      broadcastsFeatureDefinition.key,
    )
  ) {
    return
  }
  throw new ORPCError('NOT_FOUND', {
    message: 'Broadcasts is not enabled for this municipality.',
  })
}

const assertPermission = (
  context: BroadcastsServerContext,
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

const createMutation = (
  context: BroadcastsServerContext,
): BroadcastsMutation => {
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

const requestVideoProjection = async (
  context: BroadcastsServerContext,
  action:
    | 'create'
    | 'update'
    | 'publish'
    | 'unpublish'
    | 'archive'
    | 'restore'
    | 'remove',
  targetId: string,
): Promise<void> => {
  await context.broadcastsSearchPublisher?.requestVideoProjection({
    municipalityId: context.municipality.id,
    requestId: context.requestId,
    action,
    targetId,
  })
}

const prepareVideo = (
  input: BroadcastVideoCreate,
): PreparedBroadcastVideoWrite => {
  const { youtubeSource, ...video } = input
  return { ...video, youtubeVideoId: youtubeSource }
}

const returnSavedVideo = (
  result: BroadcastVideoMutationResult,
): BroadcastAdminVideo => {
  switch (result.kind) {
    case 'saved':
      return result.video
    case 'not-found':
    case 'reference-not-found':
      throw new ORPCError('NOT_FOUND', {
        message: 'Broadcast or governance reference was not found.',
      })
    case 'governance-mismatch':
      throw new ORPCError('CONFLICT', {
        message:
          'The selected session does not belong to the selected convocation.',
      })
    case 'object-not-ready':
      throw new ORPCError('CONFLICT', {
        message:
          'The cover is missing, not ready, not an image, belongs to another municipality, or belongs to another feature.',
      })
    case 'kind-conflict':
      throw new ORPCError('CONFLICT', {
        message: 'A broadcast kind cannot be changed after creation.',
      })
    case 'revision-conflict':
      throw new ORPCError('CONFLICT', {
        message: 'The broadcast changed after the editor loaded it.',
      })
    case 'invalid-state':
      throw new ORPCError('CONFLICT', {
        message: 'This Broadcasts lifecycle transition is not allowed.',
      })
  }
}

const returnRemovedVideo = (
  result: BroadcastVideoRemoveResult,
): { readonly id: string } => {
  switch (result.kind) {
    case 'removed':
      return { id: result.id }
    case 'not-found':
      throw new ORPCError('NOT_FOUND', {
        message: 'Broadcast was not found.',
      })
    case 'invalid-state':
      throw new ORPCError('CONFLICT', {
        message: 'Only an archived broadcast can be removed.',
      })
  }
}

const listPublic = os.list.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  return context.broadcastsRepository.listPublic(input)
})

const getPublic = os.get.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  const video = await context.broadcastsRepository.findPublic(input.id)
  if (!video) {
    throw new ORPCError('NOT_FOUND', {
      message: 'Broadcast was not found.',
    })
  }
  return video
})

const listFacets = os.facets.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  return context.broadcastsRepository.listPublicFacets(input.kind)
})

const getAbout = os.about.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  return context.broadcastsRepository.findAbout(input.kind)
})

const listAdmin = os.admin.list.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, broadcastsFeatureDefinition.permissions.read)
  return context.broadcastsRepository.listAdmin(input)
})

const getAdmin = os.admin.get.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, broadcastsFeatureDefinition.permissions.read)
  const video = await context.broadcastsRepository.findAdmin(input.id)
  if (!video) {
    throw new ORPCError('NOT_FOUND', {
      message: 'Broadcast was not found.',
    })
  }
  return video
})

const listAdminReferences = os.admin.references.handler(async ({ context }) => {
  assertFeatureEnabled(context)
  assertPermission(context, broadcastsFeatureDefinition.permissions.read)
  return context.broadcastsRepository.listAdminReferences()
})

const createAdmin = os.admin.create.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, broadcastsFeatureDefinition.permissions.write)
  const saved = returnSavedVideo(
    await context.broadcastsRepository.create(
      prepareVideo(input),
      createMutation(context),
    ),
  )
  await requestVideoProjection(context, 'create', saved.id)
  return saved
})

const updateAdmin = os.admin.update.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, broadcastsFeatureDefinition.permissions.write)
  const { id, youtubeSource, ...video } = input
  const saved = returnSavedVideo(
    await context.broadcastsRepository.update(
      id,
      { ...video, youtubeVideoId: youtubeSource },
      createMutation(context),
    ),
  )
  await requestVideoProjection(context, 'update', saved.id)
  return saved
})

const publishAdmin = os.admin.publish.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, broadcastsFeatureDefinition.permissions.publish)
  const saved = returnSavedVideo(
    await context.broadcastsRepository.publish(
      input.id,
      createMutation(context),
    ),
  )
  await requestVideoProjection(context, 'publish', saved.id)
  return saved
})

const unpublishAdmin = os.admin.unpublish.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, broadcastsFeatureDefinition.permissions.publish)
    const saved = returnSavedVideo(
      await context.broadcastsRepository.unpublish(
        input.id,
        createMutation(context),
      ),
    )
    await requestVideoProjection(context, 'unpublish', saved.id)
    return saved
  },
)

const archiveAdmin = os.admin.archive.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, broadcastsFeatureDefinition.permissions.write)
  const saved = returnSavedVideo(
    await context.broadcastsRepository.archive(
      input.id,
      createMutation(context),
    ),
  )
  await requestVideoProjection(context, 'archive', saved.id)
  return saved
})

const restoreAdmin = os.admin.restore.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, broadcastsFeatureDefinition.permissions.write)
  const saved = returnSavedVideo(
    await context.broadcastsRepository.restore(
      input.id,
      createMutation(context),
    ),
  )
  await requestVideoProjection(context, 'restore', saved.id)
  return saved
})

const removeAdmin = os.admin.remove.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, broadcastsFeatureDefinition.permissions.write)
  const removed = returnRemovedVideo(
    await context.broadcastsRepository.remove(
      input.id,
      createMutation(context),
    ),
  )
  await requestVideoProjection(context, 'remove', removed.id)
  return removed
})

const updateAboutAdmin = os.admin.updateAbout.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, broadcastsFeatureDefinition.permissions.write)
    return context.broadcastsRepository.updateAbout(
      input.sections.map((section) => {
        const richText = sanitizeRichText(section.body)
        return {
          kind: section.kind,
          body: richText.document,
          bodyHtml: richText.html,
        }
      }),
      createMutation(context),
    )
  },
)

export const broadcastsRouter = os.router({
  list: listPublic,
  get: getPublic,
  facets: listFacets,
  about: getAbout,
  admin: {
    list: listAdmin,
    get: getAdmin,
    references: listAdminReferences,
    create: createAdmin,
    update: updateAdmin,
    publish: publishAdmin,
    unpublish: unpublishAdmin,
    archive: archiveAdmin,
    restore: restoreAdmin,
    remove: removeAdmin,
    updateAbout: updateAboutAdmin,
  },
})
