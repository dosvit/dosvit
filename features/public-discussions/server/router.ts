import {
  type PublicDiscussionActAdminDetail,
  type PublicDiscussionComment,
  type PublicDiscussionConsultationAdminDetail,
  publicDiscussionsContract,
} from '@dosvit/contracts/public-discussions'
import { implement, ORPCError } from '@orpc/server'

import { publicDiscussionsFeatureDefinition } from '../definition'
import type {
  PublicDiscussionActSearchAction,
  PublicDiscussionConsultationSearchAction,
  PublicDiscussionDictionarySearchAction,
  PublicDiscussionsServerContext,
} from './context'
import type {
  PublicDiscussionActMutationResult,
  PublicDiscussionCommentMutationResult,
  PublicDiscussionConsultationMutationResult,
  PublicDiscussionDictionary,
  PublicDiscussionDictionaryKind,
  PublicDiscussionDictionaryMutationResult,
  PublicDiscussionDictionaryWrite,
  PublicDiscussionMutation,
  PublicDiscussionMutationFailure,
  PublicDiscussionReactionMutationResult,
  PublicDiscussionSettingsMutationResult,
} from './repository'

const os = implement(
  publicDiscussionsContract,
).$context<PublicDiscussionsServerContext>()

const featureEnabled = (context: PublicDiscussionsServerContext): boolean =>
  context.municipality.enabledFeatureKeys.includes(
    publicDiscussionsFeatureDefinition.key,
  )

const assertPublicFeatureEnabled = (
  context: PublicDiscussionsServerContext,
): void => {
  if (!featureEnabled(context)) {
    throw new ORPCError('NOT_FOUND', {
      message: 'Public Discussions is unavailable.',
    })
  }
}

const assertAdminFeatureEnabled = (
  context: PublicDiscussionsServerContext,
): void => {
  if (!featureEnabled(context)) {
    throw new ORPCError('FEATURE_DISABLED', {
      message: 'Public Discussions is disabled for this municipality.',
    })
  }
}

const assertMunicipalityMember = (
  context: PublicDiscussionsServerContext,
): void => {
  if (!context.actor) {
    throw new ORPCError('UNAUTHORIZED')
  }
  const correctOrganization =
    context.municipality.organizationId !== null &&
    context.actor.organizationId === context.municipality.organizationId
  if (!correctOrganization) {
    throw new ORPCError('FORBIDDEN', {
      message: 'Municipality membership is required.',
    })
  }
}

const assertPermission = (
  context: PublicDiscussionsServerContext,
  permission: string,
): void => {
  assertMunicipalityMember(context)
  if (!context.actor?.scopes.includes(permission)) {
    throw new ORPCError('FORBIDDEN', {
      message: `Permission ${permission} is required.`,
    })
  }
}

const municipalityActorId = (
  context: PublicDiscussionsServerContext,
): string | null => {
  const actor = context.actor
  if (
    !actor ||
    context.municipality.organizationId === null ||
    actor.organizationId !== context.municipality.organizationId
  ) {
    return null
  }
  return actor.actorId
}

const createMutation = (
  context: PublicDiscussionsServerContext,
): PublicDiscussionMutation => {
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

const requestActProjection = async (
  context: PublicDiscussionsServerContext,
  action: PublicDiscussionActSearchAction,
  targetId: string,
): Promise<void> => {
  await context.publicDiscussionsSearchPublisher?.requestActProjection({
    municipalityId: context.municipality.id,
    requestId: context.requestId,
    action,
    targetId,
  })
}

const requestConsultationProjection = async (
  context: PublicDiscussionsServerContext,
  action: PublicDiscussionConsultationSearchAction,
  targetId: string,
): Promise<void> => {
  await context.publicDiscussionsSearchPublisher?.requestConsultationProjection(
    {
      municipalityId: context.municipality.id,
      requestId: context.requestId,
      action,
      targetId,
    },
  )
}

const requestFullRebuild = async (
  context: PublicDiscussionsServerContext,
  action: PublicDiscussionDictionarySearchAction,
  targetId: string,
): Promise<void> => {
  await context.publicDiscussionsSearchPublisher?.requestFullRebuild({
    municipalityId: context.municipality.id,
    requestId: context.requestId,
    action,
    targetId,
  })
}

const throwMutationFailure = (
  result: PublicDiscussionMutationFailure,
): never => {
  switch (result.kind) {
    case 'not-found':
    case 'reference-not-found':
      throw new ORPCError('NOT_FOUND', {
        message: 'The Public Discussions record or reference was not found.',
      })
    case 'revision-conflict':
      throw new ORPCError('CONFLICT', {
        message: 'The record was changed by another request.',
      })
    case 'name-conflict':
      throw new ORPCError('CONFLICT', {
        message: 'A dictionary value with this normalized name already exists.',
      })
    case 'inactive-reference':
      throw new ORPCError('CONFLICT', {
        message: 'An inactive municipality reference cannot be selected.',
      })
    case 'object-not-ready':
      throw new ORPCError('CONFLICT', {
        message:
          'Every rich-text image must be a ready Public Discussions object.',
      })
    case 'nested-id-conflict':
      throw new ORPCError('CONFLICT', {
        message: 'A section ID belongs to another discussion.',
      })
    case 'in-use':
      throw new ORPCError('CONFLICT', {
        message: 'The dictionary or section is still in use.',
      })
    case 'parent-target-mismatch':
      throw new ORPCError('CONFLICT', {
        message: 'A reply must use exactly the same target as its parent.',
      })
    case 'reply-depth-exceeded':
      throw new ORPCError('CONFLICT', {
        message: 'Only one reply level is allowed.',
      })
    case 'target-not-open':
      throw new ORPCError('CONFLICT', {
        message: 'The participation target is not an open public discussion.',
      })
    case 'invalid-state':
      throw new ORPCError('CONFLICT', {
        message: 'The requested lifecycle or state change is not allowed.',
      })
  }
}

const returnAct = (
  result: PublicDiscussionActMutationResult,
): PublicDiscussionActAdminDetail =>
  result.kind === 'saved' ? result.act : throwMutationFailure(result)

const returnConsultation = (
  result: PublicDiscussionConsultationMutationResult,
): PublicDiscussionConsultationAdminDetail =>
  result.kind === 'saved' ? result.consultation : throwMutationFailure(result)

const returnComment = (
  result: PublicDiscussionCommentMutationResult,
): PublicDiscussionComment =>
  result.kind === 'saved' ? result.comment : throwMutationFailure(result)

const returnReaction = (result: PublicDiscussionReactionMutationResult) =>
  result.kind === 'saved' ? result.result : throwMutationFailure(result)

const returnDictionary = (
  result: PublicDiscussionDictionaryMutationResult,
): PublicDiscussionDictionary =>
  result.kind === 'saved' ? result.dictionary : throwMutationFailure(result)

const returnSettings = (result: PublicDiscussionSettingsMutationResult) =>
  result.kind === 'saved' ? result.settings : throwMutationFailure(result)

const listDictionary = async (
  context: PublicDiscussionsServerContext,
  kind: PublicDiscussionDictionaryKind,
  includeInactive: boolean,
) => {
  assertAdminFeatureEnabled(context)
  assertPermission(context, publicDiscussionsFeatureDefinition.permissions.read)
  return context.publicDiscussionsRepository.listDictionaries(
    kind,
    includeInactive,
  )
}

const createDictionary = async (
  context: PublicDiscussionsServerContext,
  kind: PublicDiscussionDictionaryKind,
  input: PublicDiscussionDictionaryWrite,
  searchAction: PublicDiscussionDictionarySearchAction,
) => {
  assertAdminFeatureEnabled(context)
  assertPermission(
    context,
    publicDiscussionsFeatureDefinition.permissions.dictionaries,
  )
  const dictionary = returnDictionary(
    await context.publicDiscussionsRepository.createDictionary(
      kind,
      input,
      createMutation(context),
    ),
  )
  await requestFullRebuild(context, searchAction, dictionary.id)
  return dictionary
}

const updateDictionary = async (
  context: PublicDiscussionsServerContext,
  kind: PublicDiscussionDictionaryKind,
  input: PublicDiscussionDictionaryWrite & {
    readonly id: string
    readonly expectedRevision: number
  },
  searchAction: PublicDiscussionDictionarySearchAction,
) => {
  assertAdminFeatureEnabled(context)
  assertPermission(
    context,
    publicDiscussionsFeatureDefinition.permissions.dictionaries,
  )
  const dictionary = returnDictionary(
    await context.publicDiscussionsRepository.updateDictionary(
      kind,
      input.id,
      input.expectedRevision,
      { name: input.name, color: input.color },
      createMutation(context),
    ),
  )
  await requestFullRebuild(context, searchAction, dictionary.id)
  return dictionary
}

const changeDictionaryState = async (
  context: PublicDiscussionsServerContext,
  kind: PublicDiscussionDictionaryKind,
  input: { readonly id: string; readonly expectedRevision: number },
  isActive: boolean,
  searchAction: PublicDiscussionDictionarySearchAction,
) => {
  assertAdminFeatureEnabled(context)
  assertPermission(
    context,
    publicDiscussionsFeatureDefinition.permissions.dictionaries,
  )
  const dictionary = returnDictionary(
    await context.publicDiscussionsRepository.changeDictionaryState(
      kind,
      input.id,
      input.expectedRevision,
      isActive,
      createMutation(context),
    ),
  )
  await requestFullRebuild(context, searchAction, dictionary.id)
  return dictionary
}

const overview = os.overview.handler(async ({ context }) => {
  assertPublicFeatureEnabled(context)
  return context.publicDiscussionsRepository.overview(context.now)
})

const listActs = os.acts.list.handler(async ({ context, input }) => {
  assertPublicFeatureEnabled(context)
  return context.publicDiscussionsRepository.listPublicActs(input, context.now)
})

const getAct = os.acts.get.handler(async ({ context, input }) => {
  assertPublicFeatureEnabled(context)
  const act = await context.publicDiscussionsRepository.findPublicAct(
    input.id,
    context.now,
    municipalityActorId(context),
  )
  if (!act) {
    throw new ORPCError('NOT_FOUND')
  }
  return act
})

const listConsultations = os.consultations.list.handler(
  async ({ context, input }) => {
    assertPublicFeatureEnabled(context)
    return context.publicDiscussionsRepository.listPublicConsultations(
      input,
      context.now,
    )
  },
)

const getConsultation = os.consultations.get.handler(
  async ({ context, input }) => {
    assertPublicFeatureEnabled(context)
    const consultation =
      await context.publicDiscussionsRepository.findPublicConsultation(
        input.id,
        context.now,
      )
    if (!consultation) {
      throw new ORPCError('NOT_FOUND')
    }
    return consultation
  },
)

const listComments = os.comments.list.handler(async ({ context, input }) => {
  assertPublicFeatureEnabled(context)
  const comments = await context.publicDiscussionsRepository.listComments(
    input,
    context.now,
    municipalityActorId(context),
  )
  if (!comments) {
    throw new ORPCError('NOT_FOUND')
  }
  return comments
})

const createComment = os.comments.create.handler(async ({ context, input }) => {
  assertPublicFeatureEnabled(context)
  assertMunicipalityMember(context)
  return returnComment(
    await context.publicDiscussionsRepository.createComment(
      input,
      createMutation(context),
      context.now,
    ),
  )
})

const react = os.comments.react.handler(async ({ context, input }) => {
  assertPublicFeatureEnabled(context)
  assertMunicipalityMember(context)
  return returnReaction(
    await context.publicDiscussionsRepository.setReaction(
      input.target,
      input.reaction,
      createMutation(context),
      context.now,
    ),
  )
})

const removeReaction = os.comments.removeReaction.handler(
  async ({ context, input }) => {
    assertPublicFeatureEnabled(context)
    assertMunicipalityMember(context)
    return returnReaction(
      await context.publicDiscussionsRepository.removeReaction(
        input.target,
        createMutation(context),
        context.now,
      ),
    )
  },
)

const adminReferences = os.admin.references.handler(async ({ context }) => {
  assertAdminFeatureEnabled(context)
  assertPermission(context, publicDiscussionsFeatureDefinition.permissions.read)
  return context.publicDiscussionsRepository.adminReferences()
})

const getSettings = os.admin.settings.get.handler(async ({ context }) => {
  assertAdminFeatureEnabled(context)
  assertPermission(context, publicDiscussionsFeatureDefinition.permissions.read)
  return context.publicDiscussionsRepository.getSettings()
})

const updateSettings = os.admin.settings.update.handler(
  async ({ context, input }) => {
    assertAdminFeatureEnabled(context)
    assertPermission(
      context,
      publicDiscussionsFeatureDefinition.permissions.write,
    )
    return returnSettings(
      await context.publicDiscussionsRepository.updateSettings(
        input.expectedRevision,
        input.data,
        createMutation(context),
      ),
    )
  },
)

const listAdminActs = os.admin.acts.list.handler(async ({ context, input }) => {
  assertAdminFeatureEnabled(context)
  assertPermission(context, publicDiscussionsFeatureDefinition.permissions.read)
  return context.publicDiscussionsRepository.listAdminActs(input, context.now)
})

const getAdminAct = os.admin.acts.get.handler(async ({ context, input }) => {
  assertAdminFeatureEnabled(context)
  assertPermission(context, publicDiscussionsFeatureDefinition.permissions.read)
  if (!context.actor) {
    throw new ORPCError('UNAUTHORIZED')
  }
  const act = await context.publicDiscussionsRepository.findAdminAct(
    input.id,
    context.now,
    context.actor.actorId,
  )
  if (!act) {
    throw new ORPCError('NOT_FOUND')
  }
  return act
})

const createAdminAct = os.admin.acts.create.handler(
  async ({ context, input }) => {
    assertAdminFeatureEnabled(context)
    assertPermission(
      context,
      publicDiscussionsFeatureDefinition.permissions.write,
    )
    const act = returnAct(
      await context.publicDiscussionsRepository.createAct(
        input,
        createMutation(context),
        context.now,
      ),
    )
    await requestActProjection(context, 'create', act.id)
    return act
  },
)

const updateAdminAct = os.admin.acts.update.handler(
  async ({ context, input }) => {
    assertAdminFeatureEnabled(context)
    assertPermission(
      context,
      publicDiscussionsFeatureDefinition.permissions.write,
    )
    const { id, expectedRevision, ...write } = input
    const act = returnAct(
      await context.publicDiscussionsRepository.updateAct(
        id,
        expectedRevision,
        write,
        createMutation(context),
        context.now,
      ),
    )
    await requestActProjection(context, 'update', act.id)
    return act
  },
)

const scheduleAdminAct = os.admin.acts.schedule.handler(
  async ({ context, input }) => {
    assertAdminFeatureEnabled(context)
    assertPermission(
      context,
      publicDiscussionsFeatureDefinition.permissions.publish,
    )
    const act = returnAct(
      await context.publicDiscussionsRepository.scheduleAct(
        input.id,
        input.expectedRevision,
        createMutation(context),
        context.now,
      ),
    )
    await requestActProjection(context, 'schedule', act.id)
    return act
  },
)

const closeAdminAct = os.admin.acts.close.handler(
  async ({ context, input }) => {
    assertAdminFeatureEnabled(context)
    assertPermission(
      context,
      publicDiscussionsFeatureDefinition.permissions.publish,
    )
    const act = returnAct(
      await context.publicDiscussionsRepository.closeAct(
        input.id,
        input.expectedRevision,
        input.reason,
        createMutation(context),
        context.now,
      ),
    )
    await requestActProjection(context, 'close', act.id)
    return act
  },
)

const visibilityAdminAct = os.admin.acts.visibility.handler(
  async ({ context, input }) => {
    assertAdminFeatureEnabled(context)
    assertPermission(
      context,
      publicDiscussionsFeatureDefinition.permissions.publish,
    )
    const act = returnAct(
      await context.publicDiscussionsRepository.changeActVisibility(
        input.id,
        input.expectedRevision,
        input.visibility,
        createMutation(context),
        context.now,
      ),
    )
    await requestActProjection(context, 'visibility', act.id)
    return act
  },
)

const archiveAdminAct = os.admin.acts.archive.handler(
  async ({ context, input }) => {
    assertAdminFeatureEnabled(context)
    assertPermission(
      context,
      publicDiscussionsFeatureDefinition.permissions.publish,
    )
    const act = returnAct(
      await context.publicDiscussionsRepository.archiveAct(
        input.id,
        input.expectedRevision,
        createMutation(context),
        context.now,
      ),
    )
    await requestActProjection(context, 'archive', act.id)
    return act
  },
)

const listAdminConsultations = os.admin.consultations.list.handler(
  async ({ context, input }) => {
    assertAdminFeatureEnabled(context)
    assertPermission(
      context,
      publicDiscussionsFeatureDefinition.permissions.read,
    )
    return context.publicDiscussionsRepository.listAdminConsultations(
      input,
      context.now,
    )
  },
)

const getAdminConsultation = os.admin.consultations.get.handler(
  async ({ context, input }) => {
    assertAdminFeatureEnabled(context)
    assertPermission(
      context,
      publicDiscussionsFeatureDefinition.permissions.read,
    )
    const consultation =
      await context.publicDiscussionsRepository.findAdminConsultation(
        input.id,
        context.now,
      )
    if (!consultation) {
      throw new ORPCError('NOT_FOUND')
    }
    return consultation
  },
)

const createAdminConsultation = os.admin.consultations.create.handler(
  async ({ context, input }) => {
    assertAdminFeatureEnabled(context)
    assertPermission(
      context,
      publicDiscussionsFeatureDefinition.permissions.write,
    )
    const consultation = returnConsultation(
      await context.publicDiscussionsRepository.createConsultation(
        input,
        createMutation(context),
        context.now,
      ),
    )
    await requestConsultationProjection(context, 'create', consultation.id)
    return consultation
  },
)

const updateAdminConsultation = os.admin.consultations.update.handler(
  async ({ context, input }) => {
    assertAdminFeatureEnabled(context)
    assertPermission(
      context,
      publicDiscussionsFeatureDefinition.permissions.write,
    )
    const { id, expectedRevision, ...write } = input
    const consultation = returnConsultation(
      await context.publicDiscussionsRepository.updateConsultation(
        id,
        expectedRevision,
        write,
        createMutation(context),
        context.now,
      ),
    )
    await requestConsultationProjection(context, 'update', consultation.id)
    return consultation
  },
)

const archiveAdminConsultation = os.admin.consultations.archive.handler(
  async ({ context, input }) => {
    assertAdminFeatureEnabled(context)
    assertPermission(
      context,
      publicDiscussionsFeatureDefinition.permissions.publish,
    )
    const consultation = returnConsultation(
      await context.publicDiscussionsRepository.archiveConsultation(
        input.id,
        input.expectedRevision,
        createMutation(context),
        context.now,
      ),
    )
    await requestConsultationProjection(context, 'archive', consultation.id)
    return consultation
  },
)

const listAdminComments = os.admin.comments.list.handler(
  async ({ context, input }) => {
    assertAdminFeatureEnabled(context)
    assertPermission(
      context,
      publicDiscussionsFeatureDefinition.permissions.moderate,
    )
    return context.publicDiscussionsRepository.listAdminComments(input)
  },
)

const moderate = os.admin.moderation.handler(async ({ context, input }) => {
  assertAdminFeatureEnabled(context)
  assertPermission(
    context,
    publicDiscussionsFeatureDefinition.permissions.moderate,
  )
  return returnComment(
    await context.publicDiscussionsRepository.moderateComment(
      input.commentId,
      input.expectedUpdatedAt,
      input.moderation,
      createMutation(context),
    ),
  )
})

const categoryHandlers = {
  list: os.admin.categories.list.handler(({ context, input }) =>
    listDictionary(context, 'category', input.includeInactive),
  ),
  create: os.admin.categories.create.handler(({ context, input }) =>
    createDictionary(context, 'category', input, 'create-category'),
  ),
  update: os.admin.categories.update.handler(({ context, input }) =>
    updateDictionary(context, 'category', input, 'update-category'),
  ),
  deactivate: os.admin.categories.deactivate.handler(({ context, input }) =>
    changeDictionaryState(
      context,
      'category',
      input,
      false,
      'deactivate-category',
    ),
  ),
  reactivate: os.admin.categories.reactivate.handler(({ context, input }) =>
    changeDictionaryState(
      context,
      'category',
      input,
      true,
      'reactivate-category',
    ),
  ),
}

const typeHandlers = {
  list: os.admin.types.list.handler(({ context, input }) =>
    listDictionary(context, 'type', input.includeInactive),
  ),
  create: os.admin.types.create.handler(({ context, input }) =>
    createDictionary(context, 'type', input, 'create-type'),
  ),
  update: os.admin.types.update.handler(({ context, input }) =>
    updateDictionary(context, 'type', input, 'update-type'),
  ),
  deactivate: os.admin.types.deactivate.handler(({ context, input }) =>
    changeDictionaryState(context, 'type', input, false, 'deactivate-type'),
  ),
  reactivate: os.admin.types.reactivate.handler(({ context, input }) =>
    changeDictionaryState(context, 'type', input, true, 'reactivate-type'),
  ),
}

const tagHandlers = {
  list: os.admin.tags.list.handler(({ context, input }) =>
    listDictionary(context, 'tag', input.includeInactive),
  ),
  create: os.admin.tags.create.handler(({ context, input }) =>
    createDictionary(context, 'tag', input, 'create-tag'),
  ),
  update: os.admin.tags.update.handler(({ context, input }) =>
    updateDictionary(context, 'tag', input, 'update-tag'),
  ),
  deactivate: os.admin.tags.deactivate.handler(({ context, input }) =>
    changeDictionaryState(context, 'tag', input, false, 'deactivate-tag'),
  ),
  reactivate: os.admin.tags.reactivate.handler(({ context, input }) =>
    changeDictionaryState(context, 'tag', input, true, 'reactivate-tag'),
  ),
}

export const publicDiscussionsRouter = os.router({
  overview,
  acts: { list: listActs, get: getAct },
  consultations: { list: listConsultations, get: getConsultation },
  comments: {
    list: listComments,
    create: createComment,
    react,
    removeReaction,
  },
  admin: {
    references: adminReferences,
    settings: { get: getSettings, update: updateSettings },
    acts: {
      list: listAdminActs,
      get: getAdminAct,
      create: createAdminAct,
      update: updateAdminAct,
      schedule: scheduleAdminAct,
      close: closeAdminAct,
      visibility: visibilityAdminAct,
      archive: archiveAdminAct,
    },
    consultations: {
      list: listAdminConsultations,
      get: getAdminConsultation,
      create: createAdminConsultation,
      update: updateAdminConsultation,
      archive: archiveAdminConsultation,
    },
    comments: { list: listAdminComments },
    moderation: moderate,
    categories: categoryHandlers,
    types: typeHandlers,
    tags: tagHandlers,
  },
})
