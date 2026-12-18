import {
  type CitizenServiceAdminDetail,
  type CitizenServiceWrite,
  type ServiceSectionAdminDetail,
  type ServiceSectionWrite,
  servicesContract,
} from '@dosvit/contracts/services'
import { sanitizeRichText } from '@dosvit/rich-text'
import { implement, ORPCError } from '@orpc/server'

import { servicesFeatureDefinition } from '../definition'
import type { ServicesServerContext } from './context'
import type {
  CitizenServiceMutationResult,
  CitizenServiceRemoveResult,
  PreparedCitizenServiceWrite,
  PreparedServiceSectionWrite,
  ServiceSectionMutationResult,
  ServiceSectionRemoveResult,
  ServicesMutation,
} from './repository'

const os = implement(servicesContract).$context<ServicesServerContext>()
const publicDownloadLifetimeSeconds = 5 * 60

const assertFeatureEnabled = (context: ServicesServerContext): void => {
  if (
    context.municipality.enabledFeatureKeys.includes(
      servicesFeatureDefinition.key,
    )
  ) {
    return
  }
  throw new ORPCError('NOT_FOUND', {
    message: 'Services is not enabled for this municipality.',
  })
}

const featureEnabled = (
  context: ServicesServerContext,
  featureKey: string,
): boolean => context.municipality.enabledFeatureKeys.includes(featureKey)

const assertPermission = (
  context: ServicesServerContext,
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

const createMutation = (context: ServicesServerContext): ServicesMutation => {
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

const requestItemProjection = async (
  context: ServicesServerContext,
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
  await context.servicesSearchPublisher?.requestItemProjection({
    municipalityId: context.municipality.id,
    requestId: context.requestId,
    action,
    targetId,
  })
}

const requestServicesRebuild = async (
  context: ServicesServerContext,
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
  await context.servicesSearchPublisher?.requestServicesRebuild({
    municipalityId: context.municipality.id,
    requestId: context.requestId,
    action,
    targetId,
  })
}

const prepareSection = (
  input: ServiceSectionWrite,
): PreparedServiceSectionWrite => {
  const welcome = sanitizeRichText(input.welcome)
  return {
    ...input,
    welcome: welcome.document,
    welcomeHtml: welcome.html,
  }
}

const prepareItem = (
  input: CitizenServiceWrite,
): PreparedCitizenServiceWrite => {
  const body = sanitizeRichText(input.body)
  const instructions = sanitizeRichText(input.instructions)
  const refusal = sanitizeRichText(input.refusal)
  return {
    ...input,
    body: body.document,
    bodyHtml: body.html,
    instructions: instructions.document,
    instructionsHtml: instructions.html,
    refusal: refusal.document,
    refusalHtml: refusal.html,
  }
}

const sameResponsible = (
  left: ServiceSectionWrite['responsible'],
  right: ServiceSectionAdminDetail['responsible'],
): boolean => left?.kind === right?.kind && left?.id === right?.id

const assertSectionDependenciesAvailable = (
  context: ServicesServerContext,
  input: ServiceSectionWrite,
  retained: ServiceSectionAdminDetail | null,
): void => {
  const assignsCommunityUnit =
    input.responsible?.kind === 'community-structure-unit' &&
    !featureEnabled(context, 'community-structure') &&
    !sameResponsible(input.responsible, retained?.responsible ?? null)
  const assignsEnterprise =
    input.responsible?.kind === 'enterprise' &&
    !featureEnabled(context, 'enterprises-registry') &&
    !sameResponsible(input.responsible, retained?.responsible ?? null)
  const assignsNewsTag =
    input.newsTagId !== null &&
    !featureEnabled(context, 'news') &&
    input.newsTagId !== retained?.newsTagId
  const assignsDocumentTag =
    input.documentTagId !== null &&
    !featureEnabled(context, 'documents') &&
    input.documentTagId !== retained?.documentTagId
  if (
    assignsCommunityUnit ||
    assignsEnterprise ||
    assignsNewsTag ||
    assignsDocumentTag
  ) {
    throw new ORPCError('CONFLICT', {
      message:
        'A reference cannot be newly assigned while its owning feature is disabled.',
    })
  }
}

const containsNewId = (
  incoming: readonly string[],
  retained: readonly string[],
): boolean => {
  const retainedIds = new Set(retained)
  return incoming.some((id) => !retainedIds.has(id))
}

const assertItemDependenciesAvailable = (
  context: ServicesServerContext,
  input: CitizenServiceWrite,
  retained: CitizenServiceAdminDetail | null,
): void => {
  const assignsEnterprise =
    !featureEnabled(context, 'enterprises-registry') &&
    containsNewId(input.providerIds, retained?.providerIds ?? [])
  const incomingDocuments = [
    ...input.relatedDocumentIds,
    ...input.rateRegulationDocumentIds,
  ]
  const retainedDocuments = [
    ...(retained?.relatedDocumentIds ?? []),
    ...(retained?.rateRegulationDocumentIds ?? []),
  ]
  const assignsDocument =
    !featureEnabled(context, 'documents') &&
    containsNewId(incomingDocuments, retainedDocuments)
  if (assignsEnterprise || assignsDocument) {
    throw new ORPCError('CONFLICT', {
      message:
        'Provider or Document references cannot be newly assigned while their feature is disabled.',
    })
  }
}

const returnSavedSection = (
  result: ServiceSectionMutationResult,
): ServiceSectionAdminDetail => {
  switch (result.kind) {
    case 'saved':
      return result.section
    case 'not-found':
    case 'reference-not-found':
      throw new ORPCError('NOT_FOUND', {
        message: 'Services section or reference was not found.',
      })
    case 'slug-conflict':
      throw new ORPCError('CONFLICT', {
        message: 'Another Services section already uses this slug.',
      })
    case 'inactive-reference':
      throw new ORPCError('CONFLICT', {
        message: 'Inactive references cannot be newly assigned.',
      })
    case 'invalid-hierarchy':
      throw new ORPCError('CONFLICT', {
        message: 'Services sections support exactly one subsection level.',
      })
    case 'invalid-state':
      throw new ORPCError('CONFLICT', {
        message: 'This Services section lifecycle transition is not allowed.',
      })
    case 'in-use':
      throw new ORPCError('CONFLICT', {
        message: 'Published descendants must be unpublished first.',
      })
  }
}

const returnRemovedSection = (
  result: ServiceSectionRemoveResult,
): { readonly id: string } => {
  switch (result.kind) {
    case 'removed':
      return { id: result.id }
    case 'not-found':
      throw new ORPCError('NOT_FOUND', {
        message: 'Services section was not found.',
      })
    case 'invalid-state':
      throw new ORPCError('CONFLICT', {
        message: 'Only an archived Services section can be removed.',
      })
    case 'in-use':
      throw new ORPCError('CONFLICT', {
        message: 'A Services section with children or items cannot be removed.',
      })
  }
}

const returnSavedItem = (
  result: CitizenServiceMutationResult,
): CitizenServiceAdminDetail => {
  switch (result.kind) {
    case 'saved':
      return result.item
    case 'not-found':
    case 'reference-not-found':
      throw new ORPCError('NOT_FOUND', {
        message: 'Citizen service or reference was not found.',
      })
    case 'slug-conflict':
      throw new ORPCError('CONFLICT', {
        message: 'Another citizen service already uses this slug.',
      })
    case 'inactive-reference':
      throw new ORPCError('CONFLICT', {
        message: 'Inactive references cannot be newly assigned.',
      })
    case 'object-not-ready':
      throw new ORPCError('CONFLICT', {
        message:
          'A template is not ready or does not belong to this municipality and feature.',
      })
    case 'nested-id-conflict':
      throw new ORPCError('CONFLICT', {
        message: 'A template relation belongs to another citizen service.',
      })
    case 'invalid-state':
      throw new ORPCError('CONFLICT', {
        message: 'This citizen service lifecycle transition is not allowed.',
      })
  }
}

const returnRemovedItem = (
  result: CitizenServiceRemoveResult,
): { readonly id: string } => {
  switch (result.kind) {
    case 'removed':
      return { id: result.id }
    case 'not-found':
      throw new ORPCError('NOT_FOUND', {
        message: 'Citizen service was not found.',
      })
    case 'invalid-state':
      throw new ORPCError('CONFLICT', {
        message: 'Only an archived citizen service can be removed.',
      })
  }
}

const catalog = os.catalog.handler(async ({ context }) => {
  assertFeatureEnabled(context)
  return context.servicesRepository.catalog()
})

const publicSection = os.section.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  const section = await context.servicesRepository.findPublicSection(input.slug)
  if (!section) {
    throw new ORPCError('NOT_FOUND', {
      message: 'Services section was not found.',
    })
  }
  return {
    ...section,
    relatedNews: featureEnabled(context, 'news') ? section.relatedNews : [],
    relatedDocuments: featureEnabled(context, 'documents')
      ? section.relatedDocuments
      : [],
  }
})

const publicItem = os.get.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  const item = await context.servicesRepository.findPublic(
    input.sectionSlug,
    input.serviceSlug,
  )
  if (!item) {
    throw new ORPCError('NOT_FOUND', {
      message: 'Citizen service was not found.',
    })
  }
  return {
    ...item,
    providers: featureEnabled(context, 'enterprises-registry')
      ? item.providers
      : [],
    relatedDocuments: featureEnabled(context, 'documents')
      ? item.relatedDocuments
      : [],
    rateRegulationDocuments: featureEnabled(context, 'documents')
      ? item.rateRegulationDocuments
      : [],
  }
})

const downloadTemplate = os.media.download.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    const template = await context.servicesRepository.findPublicTemplate(
      input.relationId,
    )
    if (!template) {
      throw new ORPCError('NOT_FOUND', {
        message: 'A public citizen-service template was not found.',
      })
    }
    if (!context.servicesDownloadSigner) {
      throw new ORPCError('SERVICE_UNAVAILABLE', {
        message: 'Services storage is not configured.',
      })
    }
    try {
      const url = await context.servicesDownloadSigner.createDownloadUrl(
        template,
        publicDownloadLifetimeSeconds,
      )
      return {
        url,
        filename: template.originalName,
        mediaType: template.mediaType,
        expiresAt: new Date(
          context.now.getTime() + publicDownloadLifetimeSeconds * 1_000,
        ).toISOString(),
      }
    } catch {
      throw new ORPCError('SERVICE_UNAVAILABLE', {
        message: 'The citizen-service template is temporarily unavailable.',
      })
    }
  },
)

const getSettings = os.admin.settings.get.handler(async ({ context }) => {
  assertFeatureEnabled(context)
  assertPermission(context, servicesFeatureDefinition.permissions.read)
  return context.servicesRepository.getSettings()
})

const updateSettings = os.admin.settings.update.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, servicesFeatureDefinition.permissions.settings)
    const about = sanitizeRichText(input.about)
    return context.servicesRepository.updateSettings(
      {
        about: about.document,
        aboutHtml: about.html,
      },
      createMutation(context),
    )
  },
)

const adminReferences = os.admin.references.handler(async ({ context }) => {
  assertFeatureEnabled(context)
  assertPermission(context, servicesFeatureDefinition.permissions.read)
  const references = await context.servicesRepository.adminReferences()
  return {
    ...references,
    dependencies: {
      communityStructureEnabled: featureEnabled(context, 'community-structure'),
      enterprisesRegistryEnabled: featureEnabled(
        context,
        'enterprises-registry',
      ),
      newsEnabled: featureEnabled(context, 'news'),
      documentsEnabled: featureEnabled(context, 'documents'),
    },
    communityStructureUnits: featureEnabled(context, 'community-structure')
      ? references.communityStructureUnits
      : [],
    enterprises: featureEnabled(context, 'enterprises-registry')
      ? references.enterprises
      : [],
    newsTags: featureEnabled(context, 'news') ? references.newsTags : [],
    documentTags: featureEnabled(context, 'documents')
      ? references.documentTags
      : [],
    documents: featureEnabled(context, 'documents') ? references.documents : [],
  }
})

const listSections = os.admin.sections.list.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, servicesFeatureDefinition.permissions.read)
    return context.servicesRepository.listSections(input)
  },
)

const getSection = os.admin.sections.get.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, servicesFeatureDefinition.permissions.read)
  const section = await context.servicesRepository.findSection(input.id)
  if (!section) {
    throw new ORPCError('NOT_FOUND', {
      message: 'Services section was not found.',
    })
  }
  return section
})

const createSection = os.admin.sections.create.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, servicesFeatureDefinition.permissions.write)
    assertSectionDependenciesAvailable(context, input, null)
    const saved = returnSavedSection(
      await context.servicesRepository.createSection(
        prepareSection(input),
        createMutation(context),
      ),
    )
    await requestServicesRebuild(context, 'create', saved.id)
    return saved
  },
)

const updateSection = os.admin.sections.update.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, servicesFeatureDefinition.permissions.write)
    const current = await context.servicesRepository.findSection(input.id)
    assertSectionDependenciesAvailable(context, input.data, current)
    const saved = returnSavedSection(
      await context.servicesRepository.updateSection(
        input.id,
        prepareSection(input.data),
        createMutation(context),
      ),
    )
    await requestServicesRebuild(context, 'update', saved.id)
    return saved
  },
)

const publishSection = os.admin.sections.publish.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, servicesFeatureDefinition.permissions.publish)
    const saved = returnSavedSection(
      await context.servicesRepository.publishSection(
        input.id,
        createMutation(context),
      ),
    )
    await requestServicesRebuild(context, 'publish', saved.id)
    return saved
  },
)

const unpublishSection = os.admin.sections.unpublish.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, servicesFeatureDefinition.permissions.publish)
    const saved = returnSavedSection(
      await context.servicesRepository.unpublishSection(
        input.id,
        createMutation(context),
      ),
    )
    await requestServicesRebuild(context, 'unpublish', saved.id)
    return saved
  },
)

const archiveSection = os.admin.sections.archive.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, servicesFeatureDefinition.permissions.write)
    const saved = returnSavedSection(
      await context.servicesRepository.archiveSection(
        input.id,
        createMutation(context),
      ),
    )
    await requestServicesRebuild(context, 'archive', saved.id)
    return saved
  },
)

const restoreSection = os.admin.sections.restore.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, servicesFeatureDefinition.permissions.write)
    const saved = returnSavedSection(
      await context.servicesRepository.restoreSection(
        input.id,
        createMutation(context),
      ),
    )
    await requestServicesRebuild(context, 'restore', saved.id)
    return saved
  },
)

const removeSection = os.admin.sections.remove.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, servicesFeatureDefinition.permissions.write)
    const removed = returnRemovedSection(
      await context.servicesRepository.removeSection(
        input.id,
        createMutation(context),
      ),
    )
    await requestServicesRebuild(context, 'remove', removed.id)
    return removed
  },
)

const listItems = os.admin.items.list.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, servicesFeatureDefinition.permissions.read)
  return context.servicesRepository.listItems(input)
})

const getItem = os.admin.items.get.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, servicesFeatureDefinition.permissions.read)
  const item = await context.servicesRepository.findItem(input.id)
  if (!item) {
    throw new ORPCError('NOT_FOUND', {
      message: 'Citizen service was not found.',
    })
  }
  return item
})

const createItem = os.admin.items.create.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, servicesFeatureDefinition.permissions.write)
  assertItemDependenciesAvailable(context, input, null)
  const saved = returnSavedItem(
    await context.servicesRepository.createItem(
      prepareItem(input),
      createMutation(context),
    ),
  )
  await requestItemProjection(context, 'create', saved.id)
  return saved
})

const updateItem = os.admin.items.update.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, servicesFeatureDefinition.permissions.write)
  const current = await context.servicesRepository.findItem(input.id)
  assertItemDependenciesAvailable(context, input.data, current)
  const saved = returnSavedItem(
    await context.servicesRepository.updateItem(
      input.id,
      prepareItem(input.data),
      createMutation(context),
    ),
  )
  await requestItemProjection(context, 'update', saved.id)
  return saved
})

const publishItem = os.admin.items.publish.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, servicesFeatureDefinition.permissions.publish)
    const saved = returnSavedItem(
      await context.servicesRepository.publishItem(
        input.id,
        createMutation(context),
      ),
    )
    await requestItemProjection(context, 'publish', saved.id)
    return saved
  },
)

const unpublishItem = os.admin.items.unpublish.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, servicesFeatureDefinition.permissions.publish)
    const saved = returnSavedItem(
      await context.servicesRepository.unpublishItem(
        input.id,
        createMutation(context),
      ),
    )
    await requestItemProjection(context, 'unpublish', saved.id)
    return saved
  },
)

const archiveItem = os.admin.items.archive.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, servicesFeatureDefinition.permissions.write)
    const saved = returnSavedItem(
      await context.servicesRepository.archiveItem(
        input.id,
        createMutation(context),
      ),
    )
    await requestItemProjection(context, 'archive', saved.id)
    return saved
  },
)

const restoreItem = os.admin.items.restore.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, servicesFeatureDefinition.permissions.write)
    const saved = returnSavedItem(
      await context.servicesRepository.restoreItem(
        input.id,
        createMutation(context),
      ),
    )
    await requestItemProjection(context, 'restore', saved.id)
    return saved
  },
)

const removeItem = os.admin.items.remove.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, servicesFeatureDefinition.permissions.write)
  const removed = returnRemovedItem(
    await context.servicesRepository.removeItem(
      input.id,
      createMutation(context),
    ),
  )
  await requestItemProjection(context, 'remove', removed.id)
  return removed
})

export const servicesRouter = os.router({
  catalog,
  section: publicSection,
  get: publicItem,
  media: {
    download: downloadTemplate,
  },
  admin: {
    settings: {
      get: getSettings,
      update: updateSettings,
    },
    references: adminReferences,
    sections: {
      list: listSections,
      get: getSection,
      create: createSection,
      update: updateSection,
      publish: publishSection,
      unpublish: unpublishSection,
      archive: archiveSection,
      restore: restoreSection,
      remove: removeSection,
    },
    items: {
      list: listItems,
      get: getItem,
      create: createItem,
      update: updateItem,
      publish: publishItem,
      unpublish: unpublishItem,
      archive: archiveItem,
      restore: restoreItem,
      remove: removeItem,
    },
  },
})
