import {
  type EnterpriseDetail,
  type EnterpriseDictionaryEntry,
  type EnterpriseOwnershipType,
  enterprisesRegistryContract,
} from '@dosvit/contracts/enterprises-registry'
import { implement, ORPCError } from '@orpc/server'
import { enterprisesRegistryFeatureDefinition } from '../definition'
import type {
  EnterprisesRegistrySearchAction,
  EnterprisesRegistryServerContext,
} from './context'
import type {
  EnterpriseMutationResult,
  EnterprisesRegistryMutation,
  OwnershipTypeMutationResult,
  OwnershipTypeReorderResult,
  SectorMutationResult,
  SectorReorderResult,
} from './repository'

const os = implement(
  enterprisesRegistryContract,
).$context<EnterprisesRegistryServerContext>()

const assertFeatureEnabled = (
  context: EnterprisesRegistryServerContext,
): void => {
  if (
    context.municipality.enabledFeatureKeys.includes(
      enterprisesRegistryFeatureDefinition.key,
    )
  ) {
    return
  }
  throw new ORPCError('NOT_FOUND', {
    message: 'Enterprises Registry is not enabled for this municipality.',
  })
}

const assertPermission = (
  context: EnterprisesRegistryServerContext,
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
  context: EnterprisesRegistryServerContext,
): EnterprisesRegistryMutation => {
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

const requestEnterpriseProjection = async (
  context: EnterprisesRegistryServerContext,
  action: Extract<
    EnterprisesRegistrySearchAction,
    `${string}-enterprise` | 'set-enterprise-status'
  >,
  targetId: string,
): Promise<void> => {
  await context.enterprisesRegistrySearchPublisher?.requestEnterpriseProjection(
    {
      municipalityId: context.municipality.id,
      requestId: context.requestId,
      action,
      targetId,
    },
  )
}

const requestSearchRebuild = async (
  context: EnterprisesRegistryServerContext,
  action: Extract<
    EnterprisesRegistrySearchAction,
    | `create-${'ownership-type' | 'sector'}`
    | `set-${'ownership-type' | 'sector'}-state`
    | `update-${'ownership-type' | 'sector'}`
  >,
  targetId: string,
): Promise<void> => {
  await context.enterprisesRegistrySearchPublisher?.requestEnterprisesRegistryRebuild(
    {
      municipalityId: context.municipality.id,
      requestId: context.requestId,
      action,
      targetId,
    },
  )
}

const withRelatedDocuments = async (
  context: EnterprisesRegistryServerContext,
  enterprise: EnterpriseDetail,
  access: 'public' | 'admin',
): Promise<EnterpriseDetail> => {
  const resolver = context.enterprisesRegistryDocumentResolver
  const relatedDocuments =
    !resolver || enterprise.relatedDocumentIds.length === 0
      ? []
      : access === 'public'
        ? await resolver.resolvePublicReferences(enterprise.relatedDocumentIds)
        : await resolver.resolveAdminReferences(enterprise.relatedDocumentIds)
  return {
    ...enterprise,
    relatedDocumentIds:
      access === 'public'
        ? relatedDocuments.map((document) => document.id)
        : [...enterprise.relatedDocumentIds],
    relatedDocuments,
  }
}

const assertNewDocumentsExist = async (
  context: EnterprisesRegistryServerContext,
  requestedIds: readonly string[],
  retainedIds: readonly string[] = [],
): Promise<void> => {
  const retained = new Set(retainedIds)
  const newIds = requestedIds.filter((id) => !retained.has(id))
  if (newIds.length === 0) return
  const resolver = context.enterprisesRegistryDocumentResolver
  if (!resolver) {
    throw new ORPCError('NOT_FOUND', {
      message: 'The Documents resolver is unavailable.',
    })
  }
  const references = await resolver.resolveAdminReferences(newIds)
  const resolvedIds = new Set(references.map((document) => document.id))
  if (newIds.some((id) => !resolvedIds.has(id))) {
    throw new ORPCError('NOT_FOUND', {
      message: 'A selected Document was not found.',
    })
  }
}

const returnSavedEnterprise = (
  result: EnterpriseMutationResult,
): Extract<
  EnterpriseMutationResult,
  { readonly kind: 'saved' }
>['enterprise'] => {
  switch (result.kind) {
    case 'saved':
      return result.enterprise
    case 'not-found':
      throw new ORPCError('NOT_FOUND', {
        message: 'Enterprise or dictionary entry was not found.',
      })
    case 'slug-conflict':
      throw new ORPCError('CONFLICT', {
        message: 'An enterprise with this slug already exists.',
      })
    case 'territorial-unit-not-found':
      throw new ORPCError('NOT_FOUND', {
        message: 'Territorial unit was not found in the current municipality.',
      })
    case 'dictionary-not-found':
      throw new ORPCError('NOT_FOUND', {
        message: 'Sector or ownership type was not found.',
      })
    case 'dictionary-inactive':
      throw new ORPCError('CONFLICT', {
        message:
          'Inactive dictionary values remain historical but cannot be assigned.',
      })
    case 'object-not-ready':
      throw new ORPCError('CONFLICT', {
        message:
          'New media must be ready, municipality-owned Enterprises Registry objects.',
      })
    case 'invalid-state':
      throw new ORPCError('CONFLICT', {
        message: 'The enterprise lifecycle or nested records are invalid.',
      })
  }
}

const returnSavedSector = (
  result: SectorMutationResult,
): Extract<SectorMutationResult, { readonly kind: 'saved' }>['sector'] => {
  switch (result.kind) {
    case 'saved':
      return result.sector
    case 'not-found':
      throw new ORPCError('NOT_FOUND', {
        message: 'Sector was not found.',
      })
    case 'title-conflict':
      throw new ORPCError('CONFLICT', {
        message: 'A sector with this title already exists.',
      })
    case 'order-conflict':
      throw new ORPCError('CONFLICT', {
        message: 'Sector order must contain every sector exactly once.',
      })
  }
}

const returnReorderedSectors = (
  result: SectorReorderResult,
): EnterpriseDictionaryEntry[] => {
  if (result.kind === 'saved') {
    return [...result.sectors]
  }
  throw new ORPCError('CONFLICT', {
    message: 'Sector order must contain every sector exactly once.',
  })
}

const returnSavedOwnershipType = (
  result: OwnershipTypeMutationResult,
): Extract<
  OwnershipTypeMutationResult,
  { readonly kind: 'saved' }
>['ownershipType'] => {
  switch (result.kind) {
    case 'saved':
      return result.ownershipType
    case 'not-found':
      throw new ORPCError('NOT_FOUND', {
        message: 'Ownership type was not found.',
      })
    case 'title-conflict':
      throw new ORPCError('CONFLICT', {
        message: 'An ownership type with this title already exists.',
      })
    case 'order-conflict':
      throw new ORPCError('CONFLICT', {
        message: 'Ownership-type order must contain every value exactly once.',
      })
  }
}

const returnReorderedOwnershipTypes = (
  result: OwnershipTypeReorderResult,
): EnterpriseOwnershipType[] => {
  if (result.kind === 'saved') {
    return [...result.ownershipTypes]
  }
  throw new ORPCError('CONFLICT', {
    message: 'Ownership-type order must contain every value exactly once.',
  })
}

const listPublic = os.list.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  return context.enterprisesRegistryRepository.listPublic(input)
})

const getPublic = os.get.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  const enterprise = await context.enterprisesRegistryRepository.findPublic(
    input.slug,
  )
  if (!enterprise) {
    throw new ORPCError('NOT_FOUND', {
      message: 'Enterprise was not found.',
    })
  }
  return withRelatedDocuments(context, enterprise, 'public')
})

const listFacets = os.facets.handler(async ({ context }) => {
  assertFeatureEnabled(context)
  return context.enterprisesRegistryRepository.publicFacets()
})

const resolveReferences = os.references.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(
    context,
    enterprisesRegistryFeatureDefinition.permissions.read,
  )
  return context.enterprisesRegistryRepository.resolveReferences(input.ids)
})

const listAdmin = os.admin.list.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(
    context,
    enterprisesRegistryFeatureDefinition.permissions.read,
  )
  return context.enterprisesRegistryRepository.listAdmin(input)
})

const getAdmin = os.admin.get.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(
    context,
    enterprisesRegistryFeatureDefinition.permissions.read,
  )
  const enterprise = await context.enterprisesRegistryRepository.findAdmin(
    input.id,
  )
  if (!enterprise) {
    throw new ORPCError('NOT_FOUND', {
      message: 'Enterprise was not found.',
    })
  }
  return withRelatedDocuments(context, enterprise, 'admin')
})

const createAdmin = os.admin.create.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(
    context,
    enterprisesRegistryFeatureDefinition.permissions.write,
  )
  await assertNewDocumentsExist(context, input.enterprise.relatedDocumentIds)
  const saved = returnSavedEnterprise(
    await context.enterprisesRegistryRepository.create(
      input.status,
      input.enterprise,
      createMutation(context),
    ),
  )
  await requestEnterpriseProjection(context, 'create-enterprise', saved.id)
  return withRelatedDocuments(context, saved, 'admin')
})

const updateAdmin = os.admin.update.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(
    context,
    enterprisesRegistryFeatureDefinition.permissions.write,
  )
  const current = await context.enterprisesRegistryRepository.findAdmin(
    input.id,
  )
  await assertNewDocumentsExist(
    context,
    input.enterprise.relatedDocumentIds,
    current?.relatedDocumentIds,
  )
  const saved = returnSavedEnterprise(
    await context.enterprisesRegistryRepository.update(
      input.id,
      input.enterprise,
      createMutation(context),
    ),
  )
  await requestEnterpriseProjection(context, 'update-enterprise', saved.id)
  return withRelatedDocuments(context, saved, 'admin')
})

const setAdminStatus = os.admin.setStatus.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      enterprisesRegistryFeatureDefinition.permissions.write,
    )
    const saved = returnSavedEnterprise(
      await context.enterprisesRegistryRepository.setStatus(
        input.id,
        input.status,
        createMutation(context),
      ),
    )
    await requestEnterpriseProjection(
      context,
      'set-enterprise-status',
      saved.id,
    )
    return withRelatedDocuments(context, saved, 'admin')
  },
)

const archiveAdmin = os.admin.archive.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(
    context,
    enterprisesRegistryFeatureDefinition.permissions.write,
  )
  const saved = returnSavedEnterprise(
    await context.enterprisesRegistryRepository.archive(
      input.id,
      createMutation(context),
    ),
  )
  await requestEnterpriseProjection(context, 'archive-enterprise', saved.id)
  return withRelatedDocuments(context, saved, 'admin')
})

const getStatistics = os.admin.statistics.handler(async ({ context }) => {
  assertFeatureEnabled(context)
  assertPermission(
    context,
    enterprisesRegistryFeatureDefinition.permissions.read,
  )
  return context.enterprisesRegistryRepository.statistics()
})

const listSectors = os.dictionaries.sectors.list.handler(
  async ({ context }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      enterprisesRegistryFeatureDefinition.permissions.read,
    )
    return context.enterprisesRegistryRepository.listSectors()
  },
)

const createSector = os.dictionaries.sectors.create.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      enterprisesRegistryFeatureDefinition.permissions.dictionaries,
    )
    const saved = returnSavedSector(
      await context.enterprisesRegistryRepository.createSector(
        input,
        createMutation(context),
      ),
    )
    await requestSearchRebuild(context, 'create-sector', saved.id)
    return saved
  },
)

const updateSector = os.dictionaries.sectors.update.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      enterprisesRegistryFeatureDefinition.permissions.dictionaries,
    )
    const saved = returnSavedSector(
      await context.enterprisesRegistryRepository.updateSector(
        input.id,
        input.value,
        createMutation(context),
      ),
    )
    await requestSearchRebuild(context, 'update-sector', saved.id)
    return saved
  },
)

const setSectorState = os.dictionaries.sectors.setState.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      enterprisesRegistryFeatureDefinition.permissions.dictionaries,
    )
    const saved = returnSavedSector(
      await context.enterprisesRegistryRepository.setSectorState(
        input.id,
        input.isActive,
        createMutation(context),
      ),
    )
    await requestSearchRebuild(context, 'set-sector-state', saved.id)
    return saved
  },
)

const reorderSectors = os.dictionaries.sectors.reorder.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      enterprisesRegistryFeatureDefinition.permissions.dictionaries,
    )
    return returnReorderedSectors(
      await context.enterprisesRegistryRepository.reorderSectors(
        input.orderedIds,
        createMutation(context),
      ),
    )
  },
)

const listOwnershipTypes = os.dictionaries.ownershipTypes.list.handler(
  async ({ context }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      enterprisesRegistryFeatureDefinition.permissions.read,
    )
    return context.enterprisesRegistryRepository.listOwnershipTypes()
  },
)

const createOwnershipType = os.dictionaries.ownershipTypes.create.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      enterprisesRegistryFeatureDefinition.permissions.dictionaries,
    )
    const saved = returnSavedOwnershipType(
      await context.enterprisesRegistryRepository.createOwnershipType(
        input,
        createMutation(context),
      ),
    )
    await requestSearchRebuild(context, 'create-ownership-type', saved.id)
    return saved
  },
)

const updateOwnershipType = os.dictionaries.ownershipTypes.update.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      enterprisesRegistryFeatureDefinition.permissions.dictionaries,
    )
    const saved = returnSavedOwnershipType(
      await context.enterprisesRegistryRepository.updateOwnershipType(
        input.id,
        input.value,
        createMutation(context),
      ),
    )
    await requestSearchRebuild(context, 'update-ownership-type', saved.id)
    return saved
  },
)

const setOwnershipTypeState = os.dictionaries.ownershipTypes.setState.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      enterprisesRegistryFeatureDefinition.permissions.dictionaries,
    )
    const saved = returnSavedOwnershipType(
      await context.enterprisesRegistryRepository.setOwnershipTypeState(
        input.id,
        input.isActive,
        createMutation(context),
      ),
    )
    await requestSearchRebuild(context, 'set-ownership-type-state', saved.id)
    return saved
  },
)

const reorderOwnershipTypes = os.dictionaries.ownershipTypes.reorder.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      enterprisesRegistryFeatureDefinition.permissions.dictionaries,
    )
    return returnReorderedOwnershipTypes(
      await context.enterprisesRegistryRepository.reorderOwnershipTypes(
        input.orderedIds,
        createMutation(context),
      ),
    )
  },
)

export const enterprisesRegistryRouter = os.router({
  list: listPublic,
  get: getPublic,
  facets: listFacets,
  references: resolveReferences,
  admin: {
    list: listAdmin,
    get: getAdmin,
    create: createAdmin,
    update: updateAdmin,
    setStatus: setAdminStatus,
    archive: archiveAdmin,
    statistics: getStatistics,
  },
  dictionaries: {
    sectors: {
      list: listSectors,
      create: createSector,
      update: updateSector,
      setState: setSectorState,
      reorder: reorderSectors,
    },
    ownershipTypes: {
      list: listOwnershipTypes,
      create: createOwnershipType,
      update: updateOwnershipType,
      setState: setOwnershipTypeState,
      reorder: reorderOwnershipTypes,
    },
  },
})
