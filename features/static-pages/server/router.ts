import {
  type StaticPageAdminDetail,
  type StaticPageWrite,
  staticPagesContract,
} from '@dosvit/contracts/static-pages'
import { implement, ORPCError } from '@orpc/server'

import { staticPagesFeatureDefinition } from '../definition'
import type { StaticPagesServerContext } from './context'
import type {
  PreparedStaticPageWrite,
  StaticPageGroupMutationResult,
  StaticPageGroupReorderResult,
  StaticPageMutationResult,
  StaticPageRemoveResult,
  StaticPagesMutation,
} from './repository'
import { sanitizeStaticPageRichText } from './rich-text'

const os = implement(staticPagesContract).$context<StaticPagesServerContext>()
const publicDownloadLifetimeSeconds = 60

const assertFeatureEnabled = (context: StaticPagesServerContext): void => {
  if (
    context.municipality.enabledFeatureKeys.includes(
      staticPagesFeatureDefinition.key,
    )
  ) {
    return
  }

  throw new ORPCError('NOT_FOUND', {
    message: 'Static Pages is not enabled for this municipality.',
  })
}

const assertPermission = (
  context: StaticPagesServerContext,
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

const prepareWrite = (input: StaticPageWrite): PreparedStaticPageWrite => {
  const richText = sanitizeStaticPageRichText(input.body)
  return {
    ...input,
    body: richText.document,
    bodyHtml: richText.html,
  }
}

const createMutation = (
  context: StaticPagesServerContext,
): StaticPagesMutation => {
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

const requestPageProjection = async (
  context: StaticPagesServerContext,
  action: 'create' | 'update' | 'set-publication' | 'archive' | 'remove',
  targetId: string,
): Promise<void> => {
  await context.staticPagesSearchPublisher?.requestPageProjection({
    municipalityId: context.municipality.id,
    requestId: context.requestId,
    action,
    targetId,
  })
}

const requestFullRebuild = async (
  context: StaticPagesServerContext,
  action: 'create-group' | 'update-group' | 'reorder-groups' | 'remove-group',
  targetId: string,
): Promise<void> => {
  await context.staticPagesSearchPublisher?.requestFullRebuild({
    municipalityId: context.municipality.id,
    requestId: context.requestId,
    action,
    targetId,
  })
}

const returnSavedPage = (
  result: StaticPageMutationResult,
): StaticPageAdminDetail => {
  switch (result.kind) {
    case 'saved':
      return result.page
    case 'not-found':
      throw new ORPCError('NOT_FOUND', {
        message: 'Static page or group was not found.',
      })
    case 'slug-conflict':
      throw new ORPCError('CONFLICT', {
        message: 'A static page with this slug already exists.',
      })
    case 'menu-limit':
      throw new ORPCError('CONFLICT', {
        message:
          'A group may contain at most three pages in the extended menu.',
      })
    case 'file-not-ready':
      throw new ORPCError('CONFLICT', {
        message: 'Every new attachment must use a ready Static Pages object.',
      })
    case 'file-type-invalid':
      throw new ORPCError('CONFLICT', {
        message: 'Gallery attachments must be images.',
      })
    case 'nested-id-conflict':
      throw new ORPCError('CONFLICT', {
        message: 'An attachment relation belongs to another page or kind.',
      })
    case 'invalid-state':
      throw new ORPCError('CONFLICT', {
        message: 'This page lifecycle transition is not allowed.',
      })
  }
}

const returnRemovedPage = (
  result: StaticPageRemoveResult,
): { readonly id: string } => {
  switch (result.kind) {
    case 'removed':
      return { id: result.id }
    case 'not-found':
      throw new ORPCError('NOT_FOUND', {
        message: 'Static page was not found.',
      })
    case 'invalid-state':
      throw new ORPCError('CONFLICT', {
        message: 'Archive the page before removing it.',
      })
  }
}

const returnSavedGroup = (result: StaticPageGroupMutationResult) => {
  switch (result.kind) {
    case 'saved':
      return result.group
    case 'not-found':
      throw new ORPCError('NOT_FOUND', {
        message: 'Static page group was not found.',
      })
    case 'slug-conflict':
      throw new ORPCError('CONFLICT', {
        message: 'A static page group with this slug already exists.',
      })
    case 'order-conflict':
      throw new ORPCError('CONFLICT', {
        message: 'The group order is stale. Reload and try again.',
      })
    case 'removed':
      throw new Error('Group removal result cannot be returned as a save')
  }
}

const returnReorderedGroups = (result: StaticPageGroupReorderResult) => {
  if (result.kind === 'saved') {
    return [...result.groups]
  }
  throw new ORPCError('CONFLICT', {
    message: 'The group order is stale. Reload and try again.',
  })
}

const returnRemovedGroup = (
  result: StaticPageGroupMutationResult,
): { readonly id: string; readonly ungroupedPageCount: number } => {
  switch (result.kind) {
    case 'removed':
      return {
        id: result.id,
        ungroupedPageCount: result.ungroupedPageCount,
      }
    case 'not-found':
      throw new ORPCError('NOT_FOUND', {
        message: 'Static page group was not found.',
      })
    case 'saved':
    case 'slug-conflict':
    case 'order-conflict':
      throw new Error('Group save result cannot be returned as a removal')
  }
}

const listPublic = os.list.handler(async ({ context }) => {
  assertFeatureEnabled(context)
  return context.staticPagesRepository.listPublic(context.now)
})

const listMenu = os.menu.handler(async ({ context }) => {
  assertFeatureEnabled(context)
  return context.staticPagesRepository.listMenu(context.now)
})

const getPublic = os.get.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  const page = await context.staticPagesRepository.findPublic(
    input.slug,
    context.now,
  )
  if (!page) {
    throw new ORPCError('NOT_FOUND', {
      message: 'Static page was not found.',
    })
  }
  return page
})

const resolvePublicRedirect = os.resolveRedirect.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    const redirect = await context.staticPagesRepository.findPublicRedirect(
      input.slug,
      context.now,
    )
    if (!redirect) {
      throw new ORPCError('NOT_FOUND', {
        message: 'Static page redirect was not found.',
      })
    }
    return redirect
  },
)

const listPublicGroup = os.listGroup.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  const group = await context.staticPagesRepository.findPublicGroup(
    input.slug,
    context.now,
  )
  if (!group) {
    throw new ORPCError('NOT_FOUND', {
      message: 'Static page group was not found.',
    })
  }
  return group
})

const downloadPublicAttachment = os.media.download.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    const attachment =
      await context.staticPagesRepository.findPublicAttachmentForDownload(
        input,
        context.now,
      )
    if (!attachment) {
      throw new ORPCError('NOT_FOUND', {
        message: 'A public Static Pages attachment was not found.',
      })
    }
    if (!context.staticPagesDownloadSigner) {
      throw new ORPCError('SERVICE_UNAVAILABLE', {
        message: 'Static Pages storage is not configured.',
      })
    }
    try {
      const url = await context.staticPagesDownloadSigner.createDownloadUrl(
        attachment,
        publicDownloadLifetimeSeconds,
      )
      return {
        url,
        originalName: attachment.originalName,
        mediaType: attachment.mediaType,
        sizeBytes: attachment.sizeBytes,
        expiresAt: new Date(
          context.now.getTime() + publicDownloadLifetimeSeconds * 1_000,
        ).toISOString(),
      }
    } catch {
      throw new ORPCError('SERVICE_UNAVAILABLE', {
        message: 'The Static Pages attachment is temporarily unavailable.',
      })
    }
  },
)

const projectPublicGalleryImage = os.media.image.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    const attachment =
      await context.staticPagesRepository.findPublicAttachmentForDownload(
        {
          kind: 'gallery',
          relationId: input.relationId,
        },
        context.now,
      )
    if (!attachment) {
      throw new ORPCError('NOT_FOUND', {
        message: 'A public Static Pages gallery image was not found.',
      })
    }
    if (!context.staticPagesDownloadSigner) {
      throw new ORPCError('SERVICE_UNAVAILABLE', {
        message: 'Static Pages image processing is not configured.',
      })
    }
    try {
      return {
        url: await context.staticPagesDownloadSigner.createImageUrl(
          attachment,
          input.variant,
        ),
      }
    } catch {
      throw new ORPCError('SERVICE_UNAVAILABLE', {
        message: 'The Static Pages image is temporarily unavailable.',
      })
    }
  },
)

const listAdmin = os.admin.list.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, staticPagesFeatureDefinition.permissions.read)
  return context.staticPagesRepository.listAdmin(input)
})

const getAdmin = os.admin.get.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, staticPagesFeatureDefinition.permissions.read)
  const page = await context.staticPagesRepository.findAdmin(input.id)
  if (!page) {
    throw new ORPCError('NOT_FOUND', {
      message: 'Static page was not found.',
    })
  }
  return page
})

const createAdmin = os.admin.create.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, staticPagesFeatureDefinition.permissions.write)

  const result = await context.staticPagesRepository.create(
    prepareWrite(input),
    createMutation(context),
  )
  const saved = returnSavedPage(result)
  await requestPageProjection(context, 'create', saved.id)
  return saved
})

const updateAdmin = os.admin.update.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, staticPagesFeatureDefinition.permissions.write)

  const { id, ...page } = input
  const result = await context.staticPagesRepository.update(
    id,
    prepareWrite(page),
    createMutation(context),
  )
  const saved = returnSavedPage(result)
  await requestPageProjection(context, 'update', saved.id)
  return saved
})

const setPublication = os.admin.setPublication.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, staticPagesFeatureDefinition.permissions.write)
    assertPermission(context, staticPagesFeatureDefinition.permissions.publish)
    const saved = returnSavedPage(
      await context.staticPagesRepository.setPublication(
        input,
        createMutation(context),
      ),
    )
    await requestPageProjection(context, 'set-publication', saved.id)
    return saved
  },
)

const archivePage = os.admin.archive.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, staticPagesFeatureDefinition.permissions.write)
  assertPermission(context, staticPagesFeatureDefinition.permissions.publish)
  const saved = returnSavedPage(
    await context.staticPagesRepository.archive(
      input.id,
      createMutation(context),
    ),
  )
  await requestPageProjection(context, 'archive', saved.id)
  return saved
})

const removePage = os.admin.remove.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, staticPagesFeatureDefinition.permissions.write)
  const removed = returnRemovedPage(
    await context.staticPagesRepository.remove(
      input.id,
      createMutation(context),
    ),
  )
  await requestPageProjection(context, 'remove', removed.id)
  return removed
})

const listGroups = os.groups.list.handler(async ({ context }) => {
  assertFeatureEnabled(context)
  assertPermission(context, staticPagesFeatureDefinition.permissions.read)
  return context.staticPagesRepository.listGroups()
})

const createGroup = os.groups.create.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, staticPagesFeatureDefinition.permissions.groups)
  const saved = returnSavedGroup(
    await context.staticPagesRepository.createGroup(
      input,
      createMutation(context),
    ),
  )
  await requestFullRebuild(context, 'create-group', saved.id)
  return saved
})

const updateGroup = os.groups.update.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, staticPagesFeatureDefinition.permissions.groups)
  const { id, ...group } = input
  const saved = returnSavedGroup(
    await context.staticPagesRepository.updateGroup(
      id,
      group,
      createMutation(context),
    ),
  )
  await requestFullRebuild(context, 'update-group', saved.id)
  return saved
})

const reorderGroups = os.groups.reorder.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, staticPagesFeatureDefinition.permissions.groups)
  const saved = returnReorderedGroups(
    await context.staticPagesRepository.reorderGroups(
      input.orderedIds,
      createMutation(context),
    ),
  )
  await requestFullRebuild(context, 'reorder-groups', context.municipality.id)
  return saved
})

const removeGroup = os.groups.remove.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, staticPagesFeatureDefinition.permissions.groups)
  const removed = returnRemovedGroup(
    await context.staticPagesRepository.removeGroup(
      input.id,
      createMutation(context),
    ),
  )
  await requestFullRebuild(context, 'remove-group', removed.id)
  return removed
})

export const staticPagesRouter = os.router({
  list: listPublic,
  menu: listMenu,
  get: getPublic,
  resolveRedirect: resolvePublicRedirect,
  listGroup: listPublicGroup,
  media: {
    download: downloadPublicAttachment,
    image: projectPublicGalleryImage,
  },
  admin: {
    list: listAdmin,
    get: getAdmin,
    create: createAdmin,
    update: updateAdmin,
    setPublication,
    archive: archivePage,
    remove: removePage,
  },
  groups: {
    list: listGroups,
    create: createGroup,
    update: updateGroup,
    reorder: reorderGroups,
    remove: removeGroup,
  },
})
