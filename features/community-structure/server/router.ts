import { communityStructureContract } from '@dosvit/contracts/community-structure'
import { implement, ORPCError } from '@orpc/server'

import { communityStructureFeatureDefinition } from '../definition'
import type { CommunityStructureServerContext } from './context'
import type {
  CommunityStructureDictionaryMutationResult,
  CommunityStructureDictionaryRemoveResult,
  CommunityStructureMutation,
  CommunityStructureMutationResult,
} from './repository'

const os = implement(
  communityStructureContract,
).$context<CommunityStructureServerContext>()

const assertFeatureEnabled = (
  context: CommunityStructureServerContext,
): void => {
  if (
    context.municipality.enabledFeatureKeys.includes(
      communityStructureFeatureDefinition.key,
    )
  ) {
    return
  }
  throw new ORPCError('NOT_FOUND', {
    message: 'Community Structure is not enabled for this municipality.',
  })
}

const assertPermission = (
  context: CommunityStructureServerContext,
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
  context: CommunityStructureServerContext,
): CommunityStructureMutation => {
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

const returnSavedUnit = (
  result: CommunityStructureMutationResult,
): Extract<
  CommunityStructureMutationResult,
  { readonly kind: 'saved' }
>['unit'] => {
  switch (result.kind) {
    case 'saved':
      return result.unit
    case 'not-found':
      throw new ORPCError('NOT_FOUND', {
        message: 'Structure unit or relation was not found.',
      })
    case 'slug-conflict':
      throw new ORPCError('CONFLICT', {
        message: 'A structure unit with this slug already exists.',
      })
    case 'hierarchy-conflict':
      throw new ORPCError('CONFLICT', {
        message:
          'The hierarchy would become cyclic or contradict active parent/child rules.',
      })
    case 'kind-conflict':
      throw new ORPCError('CONFLICT', {
        message:
          'A structure unit cannot change between person and department.',
      })
    case 'term-conflict':
      throw new ORPCError('CONFLICT', {
        message:
          'The elected term conflicts with another term or current community head.',
      })
    case 'reference-not-found':
      throw new ORPCError('NOT_FOUND', {
        message: 'A selected party, commission, or Document was not found.',
      })
    case 'object-not-ready':
      throw new ORPCError('CONFLICT', {
        message:
          'A selected file is unavailable, not ready, or owned by another feature.',
      })
    case 'nested-id-conflict':
      throw new ORPCError('CONFLICT', {
        message: 'A file relation ID is duplicated or belongs to another unit.',
      })
  }
}

const returnSavedDictionary = (
  result: CommunityStructureDictionaryMutationResult,
) => {
  switch (result.kind) {
    case 'saved':
      return result.value
    case 'not-found':
      throw new ORPCError('NOT_FOUND')
    case 'title-conflict':
      throw new ORPCError('CONFLICT', {
        message: 'A dictionary entry with this title already exists.',
      })
    case 'in-use':
      throw new ORPCError('CONFLICT', {
        message: 'This dictionary entry is used by an elected term.',
      })
  }
}

const returnRemovedDictionary = (
  result: CommunityStructureDictionaryRemoveResult,
) => {
  switch (result.kind) {
    case 'removed':
      return { id: result.id }
    case 'not-found':
      throw new ORPCError('NOT_FOUND')
    case 'in-use':
      throw new ORPCError('CONFLICT', {
        message: 'This dictionary entry is used by an elected term.',
      })
  }
}

const resolveRelatedDocuments = async (
  context: CommunityStructureServerContext,
  unitId: string,
  access: 'public' | 'admin',
) => {
  const ids =
    await context.communityStructureRepository.listRelatedDocumentIds(unitId)
  if (!context.communityStructureDocumentResolver || ids.length === 0) {
    return []
  }
  return access === 'public'
    ? context.communityStructureDocumentResolver.resolvePublicReferences(ids)
    : context.communityStructureDocumentResolver.resolveAdminReferences(ids)
}

const assertDocumentsExist = async (
  context: CommunityStructureServerContext,
  ids: readonly string[],
): Promise<void> => {
  if (ids.length === 0) return
  if (!context.communityStructureDocumentResolver) {
    throw new ORPCError('NOT_FOUND', {
      message: 'The Documents resolver is unavailable.',
    })
  }
  const references =
    await context.communityStructureDocumentResolver.resolveAdminReferences(ids)
  const resolvedIds = new Set(references.map((value) => value.id))
  if (ids.some((id) => !resolvedIds.has(id))) {
    throw new ORPCError('NOT_FOUND', {
      message: 'A selected Document was not found.',
    })
  }
}

const listPublicTree = os.tree.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  return context.communityStructureRepository.listPublic(
    input.search,
    context.now,
  )
})

const getPublicUnit = os.get.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  const unit = await context.communityStructureRepository.findPublic(
    input.slug,
    context.now,
  )
  if (!unit) {
    throw new ORPCError('NOT_FOUND', {
      message: 'Structure unit was not found.',
    })
  }
  return {
    ...unit,
    relatedDocuments: await resolveRelatedDocuments(context, unit.id, 'public'),
  }
})

const listAdminUnits = os.admin.list.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(
    context,
    communityStructureFeatureDefinition.permissions.read,
  )
  return context.communityStructureRepository.listAdmin(input)
})

const getAdminUnit = os.admin.get.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(
    context,
    communityStructureFeatureDefinition.permissions.read,
  )
  const unit = await context.communityStructureRepository.findAdmin(
    input.id,
    context.now,
  )
  if (!unit) {
    throw new ORPCError('NOT_FOUND', {
      message: 'Structure unit was not found.',
    })
  }
  return {
    ...unit,
    relatedDocuments: await resolveRelatedDocuments(context, unit.id, 'admin'),
  }
})

const createAdminUnit = os.admin.create.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(
    context,
    communityStructureFeatureDefinition.permissions.write,
  )
  await assertDocumentsExist(context, input.relatedDocumentIds)
  const unit = returnSavedUnit(
    await context.communityStructureRepository.create(
      input,
      createMutation(context),
    ),
  )
  return {
    ...unit,
    relatedDocuments: await resolveRelatedDocuments(context, unit.id, 'admin'),
  }
})

const updateAdminUnit = os.admin.update.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(
    context,
    communityStructureFeatureDefinition.permissions.write,
  )
  await assertDocumentsExist(context, input.unit.relatedDocumentIds)
  const unit = returnSavedUnit(
    await context.communityStructureRepository.update(
      input.id,
      input.unit,
      createMutation(context),
    ),
  )
  return {
    ...unit,
    relatedDocuments: await resolveRelatedDocuments(context, unit.id, 'admin'),
  }
})

const listDictionaries = os.admin.dictionaries.list.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      communityStructureFeatureDefinition.permissions.read,
    )
    return context.communityStructureRepository.listDictionaries(input.kind)
  },
)

const createDictionary = os.admin.dictionaries.create.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      communityStructureFeatureDefinition.permissions.dictionaries,
    )
    return returnSavedDictionary(
      await context.communityStructureRepository.createDictionary(
        input.kind,
        input.value,
        createMutation(context),
      ),
    )
  },
)

const updateDictionary = os.admin.dictionaries.update.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      communityStructureFeatureDefinition.permissions.dictionaries,
    )
    return returnSavedDictionary(
      await context.communityStructureRepository.updateDictionary(
        input.kind,
        input.id,
        input.value,
        createMutation(context),
      ),
    )
  },
)

const removeDictionary = os.admin.dictionaries.remove.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      communityStructureFeatureDefinition.permissions.dictionaries,
    )
    return returnRemovedDictionary(
      await context.communityStructureRepository.removeDictionary(
        input.kind,
        input.id,
        createMutation(context),
      ),
    )
  },
)

const listReferences = os.references.handler(async ({ context }) => {
  assertFeatureEnabled(context)
  assertPermission(
    context,
    communityStructureFeatureDefinition.permissions.read,
  )
  return context.communityStructureRepository.listReferences()
})

export const communityStructureRouter = os.router({
  tree: listPublicTree,
  get: getPublicUnit,
  admin: {
    list: listAdminUnits,
    get: getAdminUnit,
    create: createAdminUnit,
    update: updateAdminUnit,
    dictionaries: {
      list: listDictionaries,
      create: createDictionary,
      update: updateDictionary,
      remove: removeDictionary,
    },
  },
  references: listReferences,
})
