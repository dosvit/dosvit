import { economicProfileContract } from '@dosvit/contracts/economic-profile'
import { implement, ORPCError } from '@orpc/server'

import { economicProfileFeatureDefinition } from '../definition'
import type { EconomicProfileServerContext } from './context'
import type {
  EconomicProfileAssetMutationResult,
  EconomicProfileAssetRemoveResult,
  EconomicProfileAssetReorderResult,
  EconomicProfileMutation,
  EconomicProfileSectionMutationResult,
} from './repository'

const os = implement(
  economicProfileContract,
).$context<EconomicProfileServerContext>()

const assertFeatureEnabled = (context: EconomicProfileServerContext): void => {
  if (
    context.municipality.enabledFeatureKeys.includes(
      economicProfileFeatureDefinition.key,
    )
  ) {
    return
  }
  throw new ORPCError('NOT_FOUND', {
    message: 'Economic Profile is not enabled for this municipality.',
  })
}

const assertPermission = (
  context: EconomicProfileServerContext,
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
  context: EconomicProfileServerContext,
): EconomicProfileMutation => {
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

const returnSavedSection = (
  result: EconomicProfileSectionMutationResult,
): Extract<
  EconomicProfileSectionMutationResult,
  { readonly kind: 'saved' }
>['section'] => {
  switch (result.kind) {
    case 'saved':
      return result.section
    case 'not-found':
      throw new ORPCError('NOT_FOUND', {
        message: 'Economic Profile section was not found.',
      })
    case 'revision-conflict':
      throw new ORPCError('CONFLICT', {
        message: `The section changed at revision ${result.currentRevision}.`,
      })
    case 'invalid-payload':
      throw new ORPCError('BAD_REQUEST', {
        message: 'The section payload does not match its key.',
      })
    case 'invalid-reference':
      throw new ORPCError('INVALID_REFERENCE', {
        message:
          'The section contains an invalid asset or geography reference.',
      })
    case 'unsupported-payload-version':
      throw new ORPCError('UNSUPPORTED_VERSION', {
        message: 'The Economic Profile payload version is not supported.',
      })
  }
}

const returnSavedAsset = (
  result: EconomicProfileAssetMutationResult,
): {
  readonly asset: Extract<
    EconomicProfileAssetMutationResult,
    { readonly kind: 'saved' }
  >['asset']
  readonly revision: number
} => {
  switch (result.kind) {
    case 'saved':
      return { asset: result.asset, revision: result.revision }
    case 'not-found':
      throw new ORPCError('NOT_FOUND', {
        message: 'Economic Profile section or asset was not found.',
      })
    case 'revision-conflict':
      throw new ORPCError('CONFLICT', {
        message: `The section changed at revision ${result.currentRevision}.`,
      })
    case 'invalid-target':
      throw new ORPCError('BAD_REQUEST', {
        message: 'The selected asset role is not legal for this section item.',
      })
    case 'object-not-ready':
      throw new ORPCError('INVALID_REFERENCE', {
        message: 'The stored object is missing, foreign, or not ready.',
      })
    case 'unsupported-media-type':
      throw new ORPCError('UNSUPPORTED_MEDIA_TYPE', {
        message: 'The stored object media type is not valid for this role.',
      })
  }
}

const returnRemovedAsset = (
  result: EconomicProfileAssetRemoveResult,
): { readonly id: string; readonly revision: number } => {
  switch (result.kind) {
    case 'removed':
      return { id: result.id, revision: result.revision }
    case 'not-found':
      throw new ORPCError('NOT_FOUND', {
        message: 'Economic Profile section or asset was not found.',
      })
    case 'revision-conflict':
      throw new ORPCError('CONFLICT', {
        message: `The section changed at revision ${result.currentRevision}.`,
      })
    case 'invalid-target':
      throw new ORPCError('BAD_REQUEST', {
        message: 'Preserved import-only assets cannot be changed.',
      })
    case 'asset-in-use':
      throw new ORPCError('CONFLICT', {
        message: 'Remove the asset reference from the section before deletion.',
      })
  }
}

const returnReorderedAssets = (
  result: EconomicProfileAssetReorderResult,
): {
  readonly assets: Array<
    Extract<
      EconomicProfileAssetReorderResult,
      { readonly kind: 'saved' }
    >['assets'][number]
  >
  readonly revision: number
} => {
  switch (result.kind) {
    case 'saved':
      return { assets: [...result.assets], revision: result.revision }
    case 'not-found':
      throw new ORPCError('NOT_FOUND', {
        message: 'Economic Profile section or asset was not found.',
      })
    case 'revision-conflict':
      throw new ORPCError('CONFLICT', {
        message: `The section changed at revision ${result.currentRevision}.`,
      })
    case 'invalid-target':
      throw new ORPCError('BAD_REQUEST', {
        message: 'The reorder list must contain exactly one asset group.',
      })
  }
}

const getCategory = os.getCategory.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  const category = await context.economicProfileRepository.getCategory(
    input.category,
    context.coreProjection,
  )
  if (!category) {
    throw new ORPCError('NOT_FOUND', {
      message: 'The Economic Profile category has no visible content.',
    })
  }
  return category
})

const listSections = os.admin.listSections.handler(async ({ context }) => {
  assertFeatureEnabled(context)
  assertPermission(context, economicProfileFeatureDefinition.permissions.read)
  return context.economicProfileRepository.listSections()
})

const getSection = os.admin.getSection.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, economicProfileFeatureDefinition.permissions.read)
  const section = await context.economicProfileRepository.findSection(input.key)
  if (!section) {
    throw new ORPCError('NOT_FOUND', {
      message: 'Economic Profile section was not found.',
    })
  }
  return section
})

const saveSection = os.admin.saveSection.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, economicProfileFeatureDefinition.permissions.write)
  return returnSavedSection(
    await context.economicProfileRepository.saveSection(
      input,
      createMutation(context),
    ),
  )
})

const setSectionVisibility = os.admin.setSectionVisibility.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      economicProfileFeatureDefinition.permissions.publish,
    )
    return returnSavedSection(
      await context.economicProfileRepository.setSectionVisibility(
        input,
        createMutation(context),
      ),
    )
  },
)

const attachAsset = os.admin.assets.attach.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      economicProfileFeatureDefinition.permissions.write,
    )
    return returnSavedAsset(
      await context.economicProfileRepository.attachAsset(
        input,
        createMutation(context),
      ),
    )
  },
)

const removeAsset = os.admin.assets.remove.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      economicProfileFeatureDefinition.permissions.write,
    )
    return returnRemovedAsset(
      await context.economicProfileRepository.removeAsset(
        input,
        createMutation(context),
      ),
    )
  },
)

const reorderAssets = os.admin.assets.reorder.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      economicProfileFeatureDefinition.permissions.write,
    )
    return returnReorderedAssets(
      await context.economicProfileRepository.reorderAssets(
        input,
        createMutation(context),
      ),
    )
  },
)

const updateAssetMetadata = os.admin.assets.updateMetadata.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      economicProfileFeatureDefinition.permissions.write,
    )
    return returnSavedAsset(
      await context.economicProfileRepository.updateAssetMetadata(
        input,
        createMutation(context),
      ),
    )
  },
)

export const economicProfileRouter = os.router({
  getCategory,
  admin: {
    listSections,
    getSection,
    saveSection,
    setSectionVisibility,
    assets: {
      attach: attachAsset,
      remove: removeAsset,
      reorder: reorderAssets,
      updateMetadata: updateAssetMetadata,
    },
  },
})
