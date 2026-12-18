import {
  type CalendarAdminEvent,
  type CalendarDictionary,
  type CalendarEventWrite,
  calendarContract,
} from '@dosvit/contracts/calendar'
import { implement, ORPCError } from '@orpc/server'

import { calendarFeatureDefinition } from '../definition'
import type { CalendarServerContext } from './context'
import type {
  CalendarDictionaryMutationResult,
  CalendarDictionaryRemoveResult,
  CalendarEventMutationResult,
  CalendarEventRemoveResult,
  CalendarMutation,
} from './repository'

const os = implement(calendarContract).$context<CalendarServerContext>()

const assertFeatureEnabled = (context: CalendarServerContext): void => {
  if (
    context.municipality.enabledFeatureKeys.includes(
      calendarFeatureDefinition.key,
    )
  ) {
    return
  }
  throw new ORPCError('NOT_FOUND', {
    message: 'Calendar is not enabled for this municipality.',
  })
}

const isFeatureEnabled = (
  context: CalendarServerContext,
  featureKey: string,
): boolean => context.municipality.enabledFeatureKeys.includes(featureKey)

const assertPermission = (
  context: CalendarServerContext,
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

const createMutation = (context: CalendarServerContext): CalendarMutation => {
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

const requestEventProjection = async (
  context: CalendarServerContext,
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
  await context.calendarSearchPublisher?.requestEventProjection({
    municipalityId: context.municipality.id,
    requestId: context.requestId,
    action,
    targetId,
  })
}

const requestFullRebuild = async (
  context: CalendarServerContext,
  action:
    | 'create-type'
    | 'update-type'
    | 'set-type-active'
    | 'remove-type'
    | 'create-tag'
    | 'update-tag'
    | 'set-tag-active'
    | 'remove-tag',
  targetId: string,
): Promise<void> => {
  await context.calendarSearchPublisher?.requestFullRebuild({
    municipalityId: context.municipality.id,
    requestId: context.requestId,
    action,
    targetId,
  })
}

const assertRelatedReferencesAvailable = (
  context: CalendarServerContext,
  input: Pick<CalendarEventWrite, 'newsTagId' | 'documentTagId'>,
  retained: Pick<CalendarAdminEvent, 'newsTagId' | 'documentTagId'> | null,
): void => {
  const assignsDisabledNews =
    input.newsTagId !== null &&
    !isFeatureEnabled(context, 'news') &&
    input.newsTagId !== retained?.newsTagId
  const assignsDisabledDocuments =
    input.documentTagId !== null &&
    !isFeatureEnabled(context, 'documents') &&
    input.documentTagId !== retained?.documentTagId
  if (assignsDisabledNews || assignsDisabledDocuments) {
    throw new ORPCError('CONFLICT', {
      message:
        'Related content cannot be newly assigned while its owning feature is disabled.',
    })
  }
}

const returnSavedEvent = (
  result: CalendarEventMutationResult,
): CalendarAdminEvent => {
  switch (result.kind) {
    case 'saved':
      return result.event
    case 'not-found':
    case 'reference-not-found':
      throw new ORPCError('NOT_FOUND', {
        message: 'Calendar event or reference was not found.',
      })
    case 'slug-conflict':
      throw new ORPCError('CONFLICT', {
        message: 'Another Calendar event already uses this slug.',
      })
    case 'inactive-reference':
      throw new ORPCError('CONFLICT', {
        message: 'Inactive references cannot be newly assigned.',
      })
    case 'object-not-ready':
      throw new ORPCError('CONFLICT', {
        message: 'A selected file is not ready or does not belong to Calendar.',
      })
    case 'nested-id-conflict':
      throw new ORPCError('CONFLICT', {
        message: 'A gallery or attachment row belongs to another event.',
      })
    case 'invalid-state':
      throw new ORPCError('CONFLICT', {
        message: 'This Calendar lifecycle transition is not allowed.',
      })
  }
}

const returnRemovedEvent = (
  result: CalendarEventRemoveResult,
): { readonly id: string } => {
  switch (result.kind) {
    case 'removed':
      return { id: result.id }
    case 'not-found':
      throw new ORPCError('NOT_FOUND', {
        message: 'Calendar event was not found.',
      })
    case 'invalid-state':
      throw new ORPCError('CONFLICT', {
        message: 'Only an archived Calendar event can be removed.',
      })
  }
}

const returnSavedDictionary = (
  result: CalendarDictionaryMutationResult,
): CalendarDictionary => {
  switch (result.kind) {
    case 'saved':
      return result.value
    case 'not-found':
      throw new ORPCError('NOT_FOUND', {
        message: 'Calendar dictionary value was not found.',
      })
    case 'slug-conflict':
      throw new ORPCError('CONFLICT', {
        message: 'Another Calendar dictionary value uses this slug.',
      })
    case 'in-use':
      throw new ORPCError('CONFLICT', {
        message: 'Calendar dictionary value is still in use.',
      })
  }
}

const returnRemovedDictionary = (
  result: CalendarDictionaryRemoveResult,
): { readonly id: string } => {
  switch (result.kind) {
    case 'removed':
      return { id: result.id }
    case 'not-found':
      throw new ORPCError('NOT_FOUND', {
        message: 'Calendar dictionary value was not found.',
      })
    case 'in-use':
      throw new ORPCError('CONFLICT', {
        message: 'Calendar dictionary value is still in use.',
      })
  }
}

const listPublic = os.list.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  return context.calendarRepository.listPublic(input)
})

const getPublic = os.get.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  const event = await context.calendarRepository.findPublic(
    input.slug,
    context.now,
  )
  if (!event) {
    throw new ORPCError('NOT_FOUND', {
      message: 'Calendar event was not found.',
    })
  }
  return {
    ...event,
    relatedNews: context.municipality.enabledFeatureKeys.includes('news')
      ? event.relatedNews
      : [],
    relatedDocuments: context.municipality.enabledFeatureKeys.includes(
      'documents',
    )
      ? event.relatedDocuments
      : [],
  }
})

const listFacets = os.facets.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  return context.calendarRepository.publicFacets(input)
})

const listUpcoming = os.upcoming.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  return context.calendarRepository.upcoming(input.limit, context.now)
})

const listAdmin = os.admin.list.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, calendarFeatureDefinition.permissions.read)
  return context.calendarRepository.listAdmin(input)
})

const getAdmin = os.admin.get.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, calendarFeatureDefinition.permissions.read)
  const event = await context.calendarRepository.findAdmin(input.id)
  if (!event) {
    throw new ORPCError('NOT_FOUND', {
      message: 'Calendar event was not found.',
    })
  }
  return event
})

const adminReferences = os.admin.references.handler(async ({ context }) => {
  assertFeatureEnabled(context)
  assertPermission(context, calendarFeatureDefinition.permissions.read)
  const references = await context.calendarRepository.adminReferences()
  return {
    ...references,
    newsTags: isFeatureEnabled(context, 'news') ? references.newsTags : [],
    documentTags: isFeatureEnabled(context, 'documents')
      ? references.documentTags
      : [],
  }
})

const createAdmin = os.admin.create.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, calendarFeatureDefinition.permissions.write)
  assertRelatedReferencesAvailable(context, input, null)
  const saved = returnSavedEvent(
    await context.calendarRepository.create(input, createMutation(context)),
  )
  await requestEventProjection(context, 'create', saved.id)
  return saved
})

const updateAdmin = os.admin.update.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, calendarFeatureDefinition.permissions.write)
  const { id, ...event } = input
  const current = await context.calendarRepository.findAdmin(id)
  if (current) {
    assertRelatedReferencesAvailable(context, event, current)
  }
  const saved = returnSavedEvent(
    await context.calendarRepository.update(id, event, createMutation(context)),
  )
  await requestEventProjection(context, 'update', saved.id)
  return saved
})

const publishAdmin = os.admin.publish.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, calendarFeatureDefinition.permissions.publish)
  const saved = returnSavedEvent(
    await context.calendarRepository.publish(input.id, createMutation(context)),
  )
  await requestEventProjection(context, 'publish', saved.id)
  return saved
})

const unpublishAdmin = os.admin.unpublish.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, calendarFeatureDefinition.permissions.publish)
    const saved = returnSavedEvent(
      await context.calendarRepository.unpublish(
        input.id,
        createMutation(context),
      ),
    )
    await requestEventProjection(context, 'unpublish', saved.id)
    return saved
  },
)

const archiveAdmin = os.admin.archive.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, calendarFeatureDefinition.permissions.write)
  const saved = returnSavedEvent(
    await context.calendarRepository.archive(input.id, createMutation(context)),
  )
  await requestEventProjection(context, 'archive', saved.id)
  return saved
})

const restoreAdmin = os.admin.restore.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, calendarFeatureDefinition.permissions.write)
  const saved = returnSavedEvent(
    await context.calendarRepository.restore(input.id, createMutation(context)),
  )
  await requestEventProjection(context, 'restore', saved.id)
  return saved
})

const removeAdmin = os.admin.remove.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, calendarFeatureDefinition.permissions.write)
  const removed = returnRemovedEvent(
    await context.calendarRepository.remove(input.id, createMutation(context)),
  )
  await requestEventProjection(context, 'remove', removed.id)
  return removed
})

const listTypes = os.admin.types.list.handler(async ({ context }) => {
  assertFeatureEnabled(context)
  assertPermission(context, calendarFeatureDefinition.permissions.read)
  return context.calendarRepository.listDictionaries('type')
})

const createType = os.admin.types.create.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, calendarFeatureDefinition.permissions.dictionaries)
  const saved = returnSavedDictionary(
    await context.calendarRepository.createDictionary(
      'type',
      input,
      createMutation(context),
    ),
  )
  await requestFullRebuild(context, 'create-type', saved.id)
  return saved
})

const updateType = os.admin.types.update.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, calendarFeatureDefinition.permissions.dictionaries)
  const { id, ...value } = input
  const saved = returnSavedDictionary(
    await context.calendarRepository.updateDictionary(
      'type',
      id,
      value,
      createMutation(context),
    ),
  )
  await requestFullRebuild(context, 'update-type', saved.id)
  return saved
})

const setTypeActive = os.admin.types.setActive.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      calendarFeatureDefinition.permissions.dictionaries,
    )
    const saved = returnSavedDictionary(
      await context.calendarRepository.setDictionaryActive(
        'type',
        input.id,
        input.isActive,
        createMutation(context),
      ),
    )
    await requestFullRebuild(context, 'set-type-active', saved.id)
    return saved
  },
)

const removeType = os.admin.types.remove.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, calendarFeatureDefinition.permissions.dictionaries)
  const removed = returnRemovedDictionary(
    await context.calendarRepository.removeDictionary(
      'type',
      input.id,
      createMutation(context),
    ),
  )
  await requestFullRebuild(context, 'remove-type', removed.id)
  return removed
})

const listTags = os.admin.tags.list.handler(async ({ context }) => {
  assertFeatureEnabled(context)
  assertPermission(context, calendarFeatureDefinition.permissions.read)
  return context.calendarRepository.listDictionaries('tag')
})

const createTag = os.admin.tags.create.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, calendarFeatureDefinition.permissions.dictionaries)
  const saved = returnSavedDictionary(
    await context.calendarRepository.createDictionary(
      'tag',
      input,
      createMutation(context),
    ),
  )
  await requestFullRebuild(context, 'create-tag', saved.id)
  return saved
})

const updateTag = os.admin.tags.update.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, calendarFeatureDefinition.permissions.dictionaries)
  const { id, ...value } = input
  const saved = returnSavedDictionary(
    await context.calendarRepository.updateDictionary(
      'tag',
      id,
      value,
      createMutation(context),
    ),
  )
  await requestFullRebuild(context, 'update-tag', saved.id)
  return saved
})

const setTagActive = os.admin.tags.setActive.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      calendarFeatureDefinition.permissions.dictionaries,
    )
    const saved = returnSavedDictionary(
      await context.calendarRepository.setDictionaryActive(
        'tag',
        input.id,
        input.isActive,
        createMutation(context),
      ),
    )
    await requestFullRebuild(context, 'set-tag-active', saved.id)
    return saved
  },
)

const removeTag = os.admin.tags.remove.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, calendarFeatureDefinition.permissions.dictionaries)
  const removed = returnRemovedDictionary(
    await context.calendarRepository.removeDictionary(
      'tag',
      input.id,
      createMutation(context),
    ),
  )
  await requestFullRebuild(context, 'remove-tag', removed.id)
  return removed
})

export const calendarRouter = os.router({
  list: listPublic,
  get: getPublic,
  facets: listFacets,
  upcoming: listUpcoming,
  admin: {
    list: listAdmin,
    get: getAdmin,
    references: adminReferences,
    create: createAdmin,
    update: updateAdmin,
    publish: publishAdmin,
    unpublish: unpublishAdmin,
    archive: archiveAdmin,
    restore: restoreAdmin,
    remove: removeAdmin,
    types: {
      list: listTypes,
      create: createType,
      update: updateType,
      setActive: setTypeActive,
      remove: removeType,
    },
    tags: {
      list: listTags,
      create: createTag,
      update: updateTag,
      setActive: setTagActive,
      remove: removeTag,
    },
  },
})
