import { landingContract } from '@dosvit/contracts/landing'
import { implement, ORPCError } from '@orpc/server'

import { landingFeatureDefinition } from '../definition'
import type { LandingServerContext } from './context'
import type {
  LandingMutation,
  LandingRemoveResult,
  LandingWriteResult,
} from './repository'

const os = implement(landingContract).$context<LandingServerContext>()

const assertFeatureEnabled = (context: LandingServerContext): void => {
  if (
    context.municipality.enabledFeatureKeys.includes(
      landingFeatureDefinition.key,
    )
  ) {
    return
  }
  throw new ORPCError('NOT_FOUND', {
    message: 'Landing is not enabled for this municipality.',
  })
}

const assertPermission = (
  context: LandingServerContext,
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

const createMutation = (context: LandingServerContext): LandingMutation => {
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

const returnSaved = <Value>(
  result: LandingWriteResult<Value>,
  description: string,
): Value => {
  switch (result.kind) {
    case 'saved':
      return result.value
    case 'not-found':
      throw new ORPCError('NOT_FOUND', {
        message: `${description} was not found.`,
      })
    case 'object-not-ready':
      throw new ORPCError('CONFLICT', {
        message:
          'The selected image is missing, not ready, or belongs to another feature.',
      })
    case 'limit-reached':
      throw new ORPCError('CONFLICT', {
        message: `${description} has reached its configured limit.`,
      })
    case 'incomplete-order':
      throw new ORPCError('CONFLICT', {
        message: `${description} order must contain every current ID exactly once.`,
      })
  }
}

const returnRemoved = (
  result: LandingRemoveResult,
  description: string,
): { readonly id: string } => {
  switch (result.kind) {
    case 'removed':
      return { id: result.id }
    case 'not-found':
      throw new ORPCError('NOT_FOUND', {
        message: `${description} was not found.`,
      })
  }
}

const publicPage = os.page.handler(async ({ context }) => {
  assertFeatureEnabled(context)
  const content = await context.landingRepository.getPage(
    context.municipality.enabledFeatureKeys,
  )
  const canShowHead =
    content.appearance.showCommunityHead &&
    context.municipality.enabledFeatureKeys.includes('community-structure')
  const communityHead = canShowHead
    ? await context.landingCurrentHead.getCurrentHead()
    : null
  return { ...content, communityHead }
})

const getEditor = os.admin.getEditor.handler(async ({ context }) => {
  assertFeatureEnabled(context)
  assertPermission(context, landingFeatureDefinition.permissions.read)
  return context.landingRepository.getEditor()
})

const updateAppearance = os.admin.updateAppearance.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, landingFeatureDefinition.permissions.write)
    return returnSaved(
      await context.landingRepository.updateAppearance(
        input,
        createMutation(context),
      ),
      'Landing appearance',
    )
  },
)

const replaceGallery = os.admin.gallery.replace.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, landingFeatureDefinition.permissions.write)
    return returnSaved(
      await context.landingRepository.replaceGallery(
        input.items,
        createMutation(context),
      ),
      'Landing gallery',
    )
  },
)

const createInformer = os.admin.informers.create.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, landingFeatureDefinition.permissions.write)
    return returnSaved(
      await context.landingRepository.createInformer(
        input,
        createMutation(context),
      ),
      'Landing informer',
    )
  },
)

const updateInformer = os.admin.informers.update.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, landingFeatureDefinition.permissions.write)
    return returnSaved(
      await context.landingRepository.updateInformer(
        input,
        createMutation(context),
      ),
      'Landing informer',
    )
  },
)

const removeInformer = os.admin.informers.remove.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, landingFeatureDefinition.permissions.write)
    return returnRemoved(
      await context.landingRepository.removeInformer(
        input.id,
        createMutation(context),
      ),
      'Landing informer',
    )
  },
)

const reorderInformers = os.admin.informers.reorder.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, landingFeatureDefinition.permissions.write)
    return returnSaved(
      await context.landingRepository.reorderInformers(
        input.orderedIds,
        createMutation(context),
      ),
      'Landing informers',
    )
  },
)

const replaceShortcuts = os.admin.shortcuts.replace.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, landingFeatureDefinition.permissions.write)
    const available = new Set(context.municipality.availableFeatureKeys)
    const invalidFeature = input.featureKeys.find(
      (featureKey) =>
        featureKey === landingFeatureDefinition.key ||
        !available.has(featureKey),
    )
    if (invalidFeature) {
      throw new ORPCError('CONFLICT', {
        message: `Shortcut feature ${invalidFeature} is not compiled for this host.`,
      })
    }
    return returnSaved(
      await context.landingRepository.replaceShortcuts(
        input.featureKeys,
        createMutation(context),
      ),
      'Landing shortcuts',
    )
  },
)

const replaceSections = os.admin.sections.replace.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, landingFeatureDefinition.permissions.write)
    return returnSaved(
      await context.landingRepository.replaceSections(
        input.contributionKeys,
        createMutation(context),
      ),
      'Landing sections',
    )
  },
)

const createPartner = os.admin.partners.create.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, landingFeatureDefinition.permissions.write)
    return returnSaved(
      await context.landingRepository.createPartner(
        input,
        createMutation(context),
      ),
      'Landing partner',
    )
  },
)

const updatePartner = os.admin.partners.update.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, landingFeatureDefinition.permissions.write)
    return returnSaved(
      await context.landingRepository.updatePartner(
        input,
        createMutation(context),
      ),
      'Landing partner',
    )
  },
)

const setPartnerActive = os.admin.partners.setActive.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, landingFeatureDefinition.permissions.write)
    return returnSaved(
      await context.landingRepository.setPartnerActive(
        input.id,
        input.isActive,
        createMutation(context),
      ),
      'Landing partner',
    )
  },
)

const removePartner = os.admin.partners.remove.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, landingFeatureDefinition.permissions.write)
    return returnRemoved(
      await context.landingRepository.removePartner(
        input.id,
        createMutation(context),
      ),
      'Landing partner',
    )
  },
)

const reorderPartners = os.admin.partners.reorder.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, landingFeatureDefinition.permissions.write)
    return returnSaved(
      await context.landingRepository.reorderPartners(
        input.orderedIds,
        createMutation(context),
      ),
      'Landing partners',
    )
  },
)

const createUsefulLink = os.admin.usefulLinks.create.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, landingFeatureDefinition.permissions.write)
    return returnSaved(
      await context.landingRepository.createUsefulLink(
        input,
        createMutation(context),
      ),
      'Landing useful link',
    )
  },
)

const updateUsefulLink = os.admin.usefulLinks.update.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, landingFeatureDefinition.permissions.write)
    return returnSaved(
      await context.landingRepository.updateUsefulLink(
        input,
        createMutation(context),
      ),
      'Landing useful link',
    )
  },
)

const setUsefulLinkActive = os.admin.usefulLinks.setActive.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, landingFeatureDefinition.permissions.write)
    return returnSaved(
      await context.landingRepository.setUsefulLinkActive(
        input.id,
        input.isActive,
        createMutation(context),
      ),
      'Landing useful link',
    )
  },
)

const removeUsefulLink = os.admin.usefulLinks.remove.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, landingFeatureDefinition.permissions.write)
    return returnRemoved(
      await context.landingRepository.removeUsefulLink(
        input.id,
        createMutation(context),
      ),
      'Landing useful link',
    )
  },
)

const reorderUsefulLinks = os.admin.usefulLinks.reorder.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, landingFeatureDefinition.permissions.write)
    return returnSaved(
      await context.landingRepository.reorderUsefulLinks(
        input.orderedIds,
        createMutation(context),
      ),
      'Landing useful links',
    )
  },
)

export const landingRouter = os.router({
  page: publicPage,
  admin: {
    getEditor,
    updateAppearance,
    gallery: {
      replace: replaceGallery,
    },
    informers: {
      create: createInformer,
      update: updateInformer,
      remove: removeInformer,
      reorder: reorderInformers,
    },
    shortcuts: {
      replace: replaceShortcuts,
    },
    sections: {
      replace: replaceSections,
    },
    partners: {
      create: createPartner,
      update: updatePartner,
      setActive: setPartnerActive,
      remove: removePartner,
      reorder: reorderPartners,
    },
    usefulLinks: {
      create: createUsefulLink,
      update: updateUsefulLink,
      setActive: setUsefulLinkActive,
      remove: removeUsefulLink,
      reorder: reorderUsefulLinks,
    },
  },
})
