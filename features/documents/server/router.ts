import { documentsContract } from '@dosvit/contracts/documents'
import { implement, ORPCError } from '@orpc/server'

import { documentsFeatureDefinition } from '../definition'
import { previewDocumentBulkFilenames } from './bulk-parser'
import type { DocumentsServerContext } from './context'
import type {
  DocumentsArchiveMutationResult,
  DocumentsBulkStartResult,
  DocumentsDictionaryMutationResult,
  DocumentsDictionaryReorderResult,
  DocumentsMutation,
  DocumentsMutationResult,
  DocumentsRemoveResult,
} from './repository'

const os = implement(documentsContract).$context<DocumentsServerContext>()
const publicDownloadLifetimeSeconds = 60

const assertFeatureEnabled = (context: DocumentsServerContext): void => {
  if (
    context.municipality.enabledFeatureKeys.includes(
      documentsFeatureDefinition.key,
    )
  ) {
    return
  }
  throw new ORPCError('NOT_FOUND', {
    message: 'Documents is not enabled for this municipality.',
  })
}

const assertPermission = (
  context: DocumentsServerContext,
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

const createMutation = (context: DocumentsServerContext): DocumentsMutation => {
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

const requestDocumentProjection = async (
  context: DocumentsServerContext,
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
  await context.documentsSearchPublisher?.requestDocumentProjection({
    municipalityId: context.municipality.id,
    requestId: context.requestId,
    action,
    targetId,
  })
}

const returnSavedDocument = (
  result: DocumentsMutationResult,
): Extract<DocumentsMutationResult, { readonly kind: 'saved' }>['document'] => {
  switch (result.kind) {
    case 'saved':
      return result.document
    case 'not-found':
      throw new ORPCError('NOT_FOUND', {
        message: 'Document was not found.',
      })
    case 'reference-not-found':
      throw new ORPCError('NOT_FOUND', {
        message: 'A document reference was not found.',
      })
    case 'inactive-reference':
      throw new ORPCError('CONFLICT', {
        message: 'An inactive dictionary value cannot be newly assigned.',
      })
    case 'file-not-ready':
      throw new ORPCError('CONFLICT', {
        message: 'A ready Documents-owned main stored object is required.',
      })
    case 'nested-id-conflict':
      throw new ORPCError('CONFLICT', {
        message: 'A file relation belongs to another document.',
      })
    case 'governance-conflict':
      throw new ORPCError('CONFLICT', {
        message: 'Session and convocation do not agree.',
      })
    case 'invalid-state':
      throw new ORPCError('CONFLICT', {
        message: 'The document lifecycle transition is not allowed.',
      })
  }
}

const returnRemovedDocument = (
  result: DocumentsRemoveResult,
): { readonly id: string } => {
  switch (result.kind) {
    case 'removed':
      return { id: result.id }
    case 'not-found':
      throw new ORPCError('NOT_FOUND', {
        message: 'Document was not found.',
      })
    case 'invalid-state':
      throw new ORPCError('CONFLICT', {
        message:
          'Only an unreferenced archived document can be permanently removed.',
      })
  }
}

const returnArchive = (
  result: DocumentsArchiveMutationResult,
): Extract<
  DocumentsArchiveMutationResult,
  { readonly kind: 'saved' }
>['archive'] => {
  switch (result.kind) {
    case 'saved':
      return result.archive
    case 'not-found':
      throw new ORPCError('NOT_FOUND', {
        message: 'Document archive was not found.',
      })
    case 'conflict':
      throw new ORPCError('CONFLICT', {
        message: 'An archive with this slug already exists.',
      })
    case 'file-not-ready':
      throw new ORPCError('CONFLICT', {
        message: 'Every archive file must be a ready Documents object.',
      })
    case 'nested-id-conflict':
      throw new ORPCError('CONFLICT', {
        message: 'An archive file or directory belongs to another archive.',
      })
    case 'invalid-state':
      throw new ORPCError('CONFLICT', {
        message: 'The archive lifecycle transition is not allowed.',
      })
  }
}

const returnDictionary = <Value>(
  result: DocumentsDictionaryMutationResult<Value>,
): Value => {
  switch (result.kind) {
    case 'saved':
      return result.value
    case 'not-found':
      throw new ORPCError('NOT_FOUND', {
        message: 'Documents dictionary value was not found.',
      })
    case 'conflict':
      throw new ORPCError('CONFLICT', {
        message: 'A dictionary value with this title already exists.',
      })
    case 'reference-not-found':
      throw new ORPCError('NOT_FOUND', {
        message: 'A referenced governance value was not found.',
      })
  }
}

const returnReorderedDictionary = <Value>(
  result: DocumentsDictionaryReorderResult<Value>,
): Value[] => {
  switch (result.kind) {
    case 'saved':
      return [...result.values]
    case 'not-found':
      throw new ORPCError('NOT_FOUND', {
        message: 'The complete dictionary order was not found.',
      })
  }
}

const returnBulkStart = (
  result: DocumentsBulkStartResult,
): Extract<DocumentsBulkStartResult, { readonly kind: 'saved' }>['status'] => {
  switch (result.kind) {
    case 'saved':
      return result.status
    case 'conflict':
      throw new ORPCError('CONFLICT', {
        message: 'This idempotency key belongs to a different bulk input.',
      })
  }
}

const requestDocumentsRebuild = async (
  context: DocumentsServerContext,
  action: 'dictionary' | 'bulk',
  targetId?: string,
): Promise<void> => {
  await context.documentsSearchPublisher?.requestDocumentsRebuild?.({
    municipalityId: context.municipality.id,
    requestId: context.requestId,
    action,
    ...(targetId ? { targetId } : {}),
  })
}

const overview = os.overview.handler(async ({ context }) => {
  assertFeatureEnabled(context)
  return context.documentsRepository.overview()
})

const listPublic = os.list.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  return context.documentsRepository.listPublic(input)
})

const getPublic = os.get.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  const document = await context.documentsRepository.findPublic(input.id)
  if (!document) {
    throw new ORPCError('NOT_FOUND', {
      message: 'Document was not found.',
    })
  }
  return document
})

const facets = os.facets.handler(async ({ context }) => {
  assertFeatureEnabled(context)
  return context.documentsRepository.publicFacets()
})

const listPublicArchives = os.archives.list.handler(async ({ context }) => {
  assertFeatureEnabled(context)
  return context.documentsRepository.listPublicArchives()
})

const getPublicArchive = os.archives.get.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  const archive = await context.documentsRepository.findPublicArchive(
    input.slug,
    input.page,
    input.pageSize,
    input.search,
  )
  if (!archive) {
    throw new ORPCError('NOT_FOUND', {
      message: 'Document archive was not found.',
    })
  }
  return archive
})

const resolveReferences = os.references.resolveMany.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    return context.documentsRepository.resolvePublicReferences(input.ids)
  },
)

const searchReferences = os.references.search.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, documentsFeatureDefinition.permissions.read)
    return context.documentsRepository.searchAdminReferences(
      input.search,
      input.limit,
    )
  },
)

const tagReferences = os.tags.references.handler(async ({ context }) => {
  assertFeatureEnabled(context)
  assertPermission(context, documentsFeatureDefinition.permissions.read)
  return (await context.documentsRepository.adminReferences()).tags
})

const governanceReferences = os.governance.references.handler(
  async ({ context }) => {
    assertFeatureEnabled(context)
    assertPermission(context, documentsFeatureDefinition.permissions.read)
    const references = await context.documentsRepository.adminReferences()
    return {
      convocations: references.convocations,
      sessions: references.sessions,
    }
  },
)

const downloadPublicFile = os.files.download.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    const file =
      await context.documentsRepository.findPublicFileForDownload(input)
    if (!file) {
      throw new ORPCError('NOT_FOUND', {
        message: 'A public document file was not found.',
      })
    }
    if (!context.documentsDownloadSigner) {
      throw new ORPCError('SERVICE_UNAVAILABLE', {
        message: 'Document storage is not configured.',
      })
    }

    try {
      const url = await context.documentsDownloadSigner.createDownloadUrl(
        file,
        publicDownloadLifetimeSeconds,
      )
      return {
        url,
        originalName: file.originalName,
        mediaType: file.mediaType,
        sizeBytes: file.sizeBytes,
        expiresAt: new Date(
          context.now.getTime() + publicDownloadLifetimeSeconds * 1_000,
        ).toISOString(),
      }
    } catch {
      throw new ORPCError('SERVICE_UNAVAILABLE', {
        message: 'The document file is temporarily unavailable.',
      })
    }
  },
)

const adminReferences = os.admin.references.handler(async ({ context }) => {
  assertFeatureEnabled(context)
  assertPermission(context, documentsFeatureDefinition.permissions.read)
  return context.documentsRepository.adminReferences()
})

const listAdmin = os.admin.list.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, documentsFeatureDefinition.permissions.read)
  return context.documentsRepository.listAdmin(input)
})

const getAdmin = os.admin.get.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, documentsFeatureDefinition.permissions.read)
  const document = await context.documentsRepository.findAdmin(input.id)
  if (!document) {
    throw new ORPCError('NOT_FOUND', {
      message: 'Document was not found.',
    })
  }
  return document
})

const createAdmin = os.admin.create.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, documentsFeatureDefinition.permissions.write)
  const saved = returnSavedDocument(
    await context.documentsRepository.create(input, createMutation(context)),
  )
  await requestDocumentProjection(context, 'create', saved.id)
  return saved
})

const updateAdmin = os.admin.update.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, documentsFeatureDefinition.permissions.write)
  const saved = returnSavedDocument(
    await context.documentsRepository.update(input, createMutation(context)),
  )
  await requestDocumentProjection(context, 'update', saved.id)
  return saved
})

const publishAdmin = os.admin.publish.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, documentsFeatureDefinition.permissions.publish)
  const saved = returnSavedDocument(
    await context.documentsRepository.publish(
      input.id,
      createMutation(context),
    ),
  )
  await requestDocumentProjection(context, 'publish', saved.id)
  return saved
})

const unpublishAdmin = os.admin.unpublish.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, documentsFeatureDefinition.permissions.publish)
    const saved = returnSavedDocument(
      await context.documentsRepository.unpublish(
        input.id,
        createMutation(context),
      ),
    )
    await requestDocumentProjection(context, 'unpublish', saved.id)
    return saved
  },
)

const archiveAdmin = os.admin.archive.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, documentsFeatureDefinition.permissions.publish)
  const saved = returnSavedDocument(
    await context.documentsRepository.archive(
      input.id,
      createMutation(context),
    ),
  )
  await requestDocumentProjection(context, 'archive', saved.id)
  return saved
})

const restoreAdmin = os.admin.restore.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, documentsFeatureDefinition.permissions.publish)
  const saved = returnSavedDocument(
    await context.documentsRepository.restore(
      input.id,
      createMutation(context),
    ),
  )
  await requestDocumentProjection(context, 'restore', saved.id)
  return saved
})

const removeAdmin = os.admin.remove.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, documentsFeatureDefinition.permissions.write)
  const removed = returnRemovedDocument(
    await context.documentsRepository.remove(input.id, createMutation(context)),
  )
  await requestDocumentProjection(context, 'remove', removed.id)
  return removed
})

const statisticsAdmin = os.admin.statistics.handler(async ({ context }) => {
  assertFeatureEnabled(context)
  assertPermission(context, documentsFeatureDefinition.permissions.read)
  return context.documentsRepository.statistics()
})

const listTypes = os.admin.dictionaries.types.list.handler(
  async ({ context }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      documentsFeatureDefinition.permissions.dictionaries,
    )
    return (await context.documentsRepository.adminReferences()).types
  },
)
const createType = os.admin.dictionaries.types.create.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      documentsFeatureDefinition.permissions.dictionaries,
    )
    const value = returnDictionary(
      await context.documentsRepository.createType(
        input,
        createMutation(context),
      ),
    )
    await requestDocumentsRebuild(context, 'dictionary', value.id)
    return value
  },
)
const updateType = os.admin.dictionaries.types.update.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      documentsFeatureDefinition.permissions.dictionaries,
    )
    const value = returnDictionary(
      await context.documentsRepository.updateType(
        input,
        createMutation(context),
      ),
    )
    await requestDocumentsRebuild(context, 'dictionary', value.id)
    return value
  },
)
const setTypeActive = os.admin.dictionaries.types.setActive.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      documentsFeatureDefinition.permissions.dictionaries,
    )
    const value = returnDictionary(
      await context.documentsRepository.setTypeActive(
        input.id,
        input.isActive,
        createMutation(context),
      ),
    )
    await requestDocumentsRebuild(context, 'dictionary', value.id)
    return value
  },
)
const reorderTypes = os.admin.dictionaries.types.reorder.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      documentsFeatureDefinition.permissions.dictionaries,
    )
    const values = returnReorderedDictionary(
      await context.documentsRepository.reorderTypes(
        input.ids,
        createMutation(context),
      ),
    )
    await requestDocumentsRebuild(context, 'dictionary')
    return values
  },
)

const listBusinessStatuses =
  os.admin.dictionaries.businessStatuses.list.handler(async ({ context }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      documentsFeatureDefinition.permissions.dictionaries,
    )
    return (await context.documentsRepository.adminReferences())
      .businessStatuses
  })
const createBusinessStatus =
  os.admin.dictionaries.businessStatuses.create.handler(
    async ({ context, input }) => {
      assertFeatureEnabled(context)
      assertPermission(
        context,
        documentsFeatureDefinition.permissions.dictionaries,
      )
      const value = returnDictionary(
        await context.documentsRepository.createBusinessStatus(
          input,
          createMutation(context),
        ),
      )
      await requestDocumentsRebuild(context, 'dictionary', value.id)
      return value
    },
  )
const updateBusinessStatus =
  os.admin.dictionaries.businessStatuses.update.handler(
    async ({ context, input }) => {
      assertFeatureEnabled(context)
      assertPermission(
        context,
        documentsFeatureDefinition.permissions.dictionaries,
      )
      const value = returnDictionary(
        await context.documentsRepository.updateBusinessStatus(
          input,
          createMutation(context),
        ),
      )
      await requestDocumentsRebuild(context, 'dictionary', value.id)
      return value
    },
  )
const setBusinessStatusActive =
  os.admin.dictionaries.businessStatuses.setActive.handler(
    async ({ context, input }) => {
      assertFeatureEnabled(context)
      assertPermission(
        context,
        documentsFeatureDefinition.permissions.dictionaries,
      )
      const value = returnDictionary(
        await context.documentsRepository.setBusinessStatusActive(
          input.id,
          input.isActive,
          createMutation(context),
        ),
      )
      await requestDocumentsRebuild(context, 'dictionary', value.id)
      return value
    },
  )

const listCategories = os.admin.dictionaries.categories.list.handler(
  async ({ context }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      documentsFeatureDefinition.permissions.dictionaries,
    )
    return (await context.documentsRepository.adminReferences()).categories
  },
)
const createCategory = os.admin.dictionaries.categories.create.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      documentsFeatureDefinition.permissions.dictionaries,
    )
    const value = returnDictionary(
      await context.documentsRepository.createCategory(
        input,
        createMutation(context),
      ),
    )
    await requestDocumentsRebuild(context, 'dictionary', value.id)
    return value
  },
)
const updateCategory = os.admin.dictionaries.categories.update.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      documentsFeatureDefinition.permissions.dictionaries,
    )
    const value = returnDictionary(
      await context.documentsRepository.updateCategory(
        input,
        createMutation(context),
      ),
    )
    await requestDocumentsRebuild(context, 'dictionary', value.id)
    return value
  },
)
const setCategoryActive = os.admin.dictionaries.categories.setActive.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      documentsFeatureDefinition.permissions.dictionaries,
    )
    const value = returnDictionary(
      await context.documentsRepository.setCategoryActive(
        input.id,
        input.isActive,
        createMutation(context),
      ),
    )
    await requestDocumentsRebuild(context, 'dictionary', value.id)
    return value
  },
)
const reorderCategories = os.admin.dictionaries.categories.reorder.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      documentsFeatureDefinition.permissions.dictionaries,
    )
    const values = returnReorderedDictionary(
      await context.documentsRepository.reorderCategories(
        input.ids,
        createMutation(context),
      ),
    )
    await requestDocumentsRebuild(context, 'dictionary')
    return values
  },
)

const listTags = os.admin.dictionaries.tags.list.handler(
  async ({ context }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      documentsFeatureDefinition.permissions.dictionaries,
    )
    return (await context.documentsRepository.adminReferences()).tags
  },
)
const createTag = os.admin.dictionaries.tags.create.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      documentsFeatureDefinition.permissions.dictionaries,
    )
    const value = returnDictionary(
      await context.documentsRepository.createTag(
        input,
        createMutation(context),
      ),
    )
    await requestDocumentsRebuild(context, 'dictionary', value.id)
    return value
  },
)
const updateTag = os.admin.dictionaries.tags.update.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      documentsFeatureDefinition.permissions.dictionaries,
    )
    const value = returnDictionary(
      await context.documentsRepository.updateTag(
        input,
        createMutation(context),
      ),
    )
    await requestDocumentsRebuild(context, 'dictionary', value.id)
    return value
  },
)
const setTagActive = os.admin.dictionaries.tags.setActive.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      documentsFeatureDefinition.permissions.dictionaries,
    )
    const value = returnDictionary(
      await context.documentsRepository.setTagActive(
        input.id,
        input.isActive,
        createMutation(context),
      ),
    )
    await requestDocumentsRebuild(context, 'dictionary', value.id)
    return value
  },
)

const listKeywords = os.admin.dictionaries.keywords.list.handler(
  async ({ context }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      documentsFeatureDefinition.permissions.dictionaries,
    )
    return (await context.documentsRepository.adminReferences()).keywords
  },
)
const createKeyword = os.admin.dictionaries.keywords.create.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      documentsFeatureDefinition.permissions.dictionaries,
    )
    const value = returnDictionary(
      await context.documentsRepository.createKeyword(
        input,
        createMutation(context),
      ),
    )
    await requestDocumentsRebuild(context, 'dictionary', value.id)
    return value
  },
)
const updateKeyword = os.admin.dictionaries.keywords.update.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      documentsFeatureDefinition.permissions.dictionaries,
    )
    const value = returnDictionary(
      await context.documentsRepository.updateKeyword(
        input,
        createMutation(context),
      ),
    )
    await requestDocumentsRebuild(context, 'dictionary', value.id)
    return value
  },
)

const listConvocations = os.admin.dictionaries.convocations.list.handler(
  async ({ context }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      documentsFeatureDefinition.permissions.dictionaries,
    )
    return (await context.documentsRepository.adminReferences()).convocations
  },
)
const createConvocation = os.admin.dictionaries.convocations.create.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      documentsFeatureDefinition.permissions.dictionaries,
    )
    const value = returnDictionary(
      await context.documentsRepository.createConvocation(
        input,
        createMutation(context),
      ),
    )
    await requestDocumentsRebuild(context, 'dictionary', value.id)
    return value
  },
)
const updateConvocation = os.admin.dictionaries.convocations.update.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      documentsFeatureDefinition.permissions.dictionaries,
    )
    const value = returnDictionary(
      await context.documentsRepository.updateConvocation(
        input,
        createMutation(context),
      ),
    )
    await requestDocumentsRebuild(context, 'dictionary', value.id)
    return value
  },
)
const reorderConvocations = os.admin.dictionaries.convocations.reorder.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      documentsFeatureDefinition.permissions.dictionaries,
    )
    const values = returnReorderedDictionary(
      await context.documentsRepository.reorderConvocations(
        input.ids,
        createMutation(context),
      ),
    )
    await requestDocumentsRebuild(context, 'dictionary')
    return values
  },
)

const listSessions = os.admin.dictionaries.sessions.list.handler(
  async ({ context }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      documentsFeatureDefinition.permissions.dictionaries,
    )
    return (await context.documentsRepository.adminReferences()).sessions
  },
)
const createSession = os.admin.dictionaries.sessions.create.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      documentsFeatureDefinition.permissions.dictionaries,
    )
    const value = returnDictionary(
      await context.documentsRepository.createSession(
        input,
        createMutation(context),
      ),
    )
    await requestDocumentsRebuild(context, 'dictionary', value.id)
    return value
  },
)
const updateSession = os.admin.dictionaries.sessions.update.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      documentsFeatureDefinition.permissions.dictionaries,
    )
    const value = returnDictionary(
      await context.documentsRepository.updateSession(
        input,
        createMutation(context),
      ),
    )
    await requestDocumentsRebuild(context, 'dictionary', value.id)
    return value
  },
)
const reorderSessions = os.admin.dictionaries.sessions.reorder.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      documentsFeatureDefinition.permissions.dictionaries,
    )
    const values = returnReorderedDictionary(
      await context.documentsRepository.reorderSessions(
        input.ids,
        createMutation(context),
      ),
    )
    await requestDocumentsRebuild(context, 'dictionary')
    return values
  },
)

const listAdminArchives = os.admin.archives.list.handler(
  async ({ context }) => {
    assertFeatureEnabled(context)
    assertPermission(context, documentsFeatureDefinition.permissions.archives)
    return context.documentsRepository.listAdminArchives()
  },
)

const getAdminArchive = os.admin.archives.get.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, documentsFeatureDefinition.permissions.archives)
    const archive = await context.documentsRepository.findAdminArchive(
      input.slug,
      input.page,
      input.pageSize,
      input.search,
    )
    if (!archive) {
      throw new ORPCError('NOT_FOUND', {
        message: 'Document archive was not found.',
      })
    }
    return archive
  },
)

const createAdminArchive = os.admin.archives.create.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, documentsFeatureDefinition.permissions.archives)
    return returnArchive(
      await context.documentsRepository.createArchive(
        input,
        createMutation(context),
      ),
    )
  },
)

const updateAdminArchive = os.admin.archives.update.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, documentsFeatureDefinition.permissions.archives)
    return returnArchive(
      await context.documentsRepository.updateArchive(
        input,
        createMutation(context),
      ),
    )
  },
)

const publishAdminArchive = os.admin.archives.publish.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, documentsFeatureDefinition.permissions.archives)
    return returnArchive(
      await context.documentsRepository.publishArchive(
        input.id,
        createMutation(context),
      ),
    )
  },
)

const unpublishAdminArchive = os.admin.archives.unpublish.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, documentsFeatureDefinition.permissions.archives)
    return returnArchive(
      await context.documentsRepository.unpublishArchive(
        input.id,
        createMutation(context),
      ),
    )
  },
)

const archiveAdminArchive = os.admin.archives.archive.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, documentsFeatureDefinition.permissions.archives)
    return returnArchive(
      await context.documentsRepository.archiveArchive(
        input.id,
        createMutation(context),
      ),
    )
  },
)

const restoreAdminArchive = os.admin.archives.restore.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, documentsFeatureDefinition.permissions.archives)
    return returnArchive(
      await context.documentsRepository.restoreArchive(
        input.id,
        createMutation(context),
      ),
    )
  },
)

const previewBulk = os.admin.bulk.preview.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, documentsFeatureDefinition.permissions.write)
    return previewDocumentBulkFilenames(input)
  },
)

const startBulk = os.admin.bulk.start.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, documentsFeatureDefinition.permissions.write)
  const status = returnBulkStart(
    await context.documentsRepository.startBulk(input, createMutation(context)),
  )
  await context.documentsBulkPublisher?.requestBulkRun({
    municipalityId: context.municipality.id,
    requestId: context.requestId,
    runId: status.id,
    idempotencyKey: status.idempotencyKey,
  })
  return status
})

const getBulkStatus = os.admin.bulk.status.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, documentsFeatureDefinition.permissions.read)
    const status = await context.documentsRepository.bulkStatus(input.id)
    if (!status) {
      throw new ORPCError('NOT_FOUND', {
        message: 'Documents bulk run was not found.',
      })
    }
    return status
  },
)

export const documentsRouter = os.router({
  overview,
  list: listPublic,
  get: getPublic,
  facets,
  archives: {
    list: listPublicArchives,
    get: getPublicArchive,
  },
  references: {
    resolveMany: resolveReferences,
    search: searchReferences,
  },
  tags: {
    references: tagReferences,
  },
  governance: {
    references: governanceReferences,
  },
  files: {
    download: downloadPublicFile,
  },
  admin: {
    references: adminReferences,
    list: listAdmin,
    get: getAdmin,
    create: createAdmin,
    update: updateAdmin,
    publish: publishAdmin,
    unpublish: unpublishAdmin,
    archive: archiveAdmin,
    restore: restoreAdmin,
    remove: removeAdmin,
    statistics: statisticsAdmin,
    dictionaries: {
      types: {
        list: listTypes,
        create: createType,
        update: updateType,
        setActive: setTypeActive,
        reorder: reorderTypes,
      },
      businessStatuses: {
        list: listBusinessStatuses,
        create: createBusinessStatus,
        update: updateBusinessStatus,
        setActive: setBusinessStatusActive,
      },
      categories: {
        list: listCategories,
        create: createCategory,
        update: updateCategory,
        setActive: setCategoryActive,
        reorder: reorderCategories,
      },
      tags: {
        list: listTags,
        create: createTag,
        update: updateTag,
        setActive: setTagActive,
      },
      keywords: {
        list: listKeywords,
        create: createKeyword,
        update: updateKeyword,
      },
      convocations: {
        list: listConvocations,
        create: createConvocation,
        update: updateConvocation,
        reorder: reorderConvocations,
      },
      sessions: {
        list: listSessions,
        create: createSession,
        update: updateSession,
        reorder: reorderSessions,
      },
    },
    archives: {
      list: listAdminArchives,
      get: getAdminArchive,
      create: createAdminArchive,
      update: updateAdminArchive,
      publish: publishAdminArchive,
      unpublish: unpublishAdminArchive,
      archive: archiveAdminArchive,
      restore: restoreAdminArchive,
    },
    bulk: {
      preview: previewBulk,
      start: startBulk,
      status: getBulkStatus,
    },
  },
})
