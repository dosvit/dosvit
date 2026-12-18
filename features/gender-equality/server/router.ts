import {
  type GenderEqualityAdminSection,
  type GenderEqualitySettings,
  genderEqualityContract,
} from '@dosvit/contracts/gender-equality'
import { sanitizeRichText } from '@dosvit/rich-text'
import { implement, ORPCError } from '@orpc/server'

import { genderEqualityFeatureDefinition } from '../definition'
import type { GenderEqualityServerContext } from './context'
import type {
  GenderEqualityMutation,
  GenderEqualityMutationResult,
} from './repository'

const os = implement(
  genderEqualityContract,
).$context<GenderEqualityServerContext>()

const featureEnabled = (
  context: GenderEqualityServerContext,
  key: string,
): boolean => context.municipality.enabledFeatureKeys.includes(key)

const assertFeatureEnabled = (context: GenderEqualityServerContext): void => {
  if (featureEnabled(context, genderEqualityFeatureDefinition.key)) {
    return
  }
  throw new ORPCError('NOT_FOUND', {
    message: 'Gender Equality is not enabled for this municipality.',
  })
}

const assertPermission = (
  context: GenderEqualityServerContext,
  permission: string,
): void => {
  if (!context.actor) {
    throw new ORPCError('UNAUTHORIZED')
  }
  const sameOrganization =
    context.municipality.organizationId !== null &&
    context.actor.organizationId === context.municipality.organizationId
  if (!sameOrganization || !context.actor.scopes.includes(permission)) {
    throw new ORPCError('FORBIDDEN', {
      message: `Permission ${permission} is required.`,
    })
  }
}

const createMutation = (
  context: GenderEqualityServerContext,
): GenderEqualityMutation => {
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

const returnMutation = <Value>(
  result: GenderEqualityMutationResult<Value>,
): Value => {
  switch (result.kind) {
    case 'updated':
      return result.value
    case 'not-found':
      throw new ORPCError('NOT_FOUND', {
        message: 'Gender Equality content was not found.',
      })
    case 'revision-conflict':
      throw new ORPCError('CONFLICT', {
        message: 'Content changed after it was loaded. Reload and try again.',
      })
    case 'reference-not-found':
      throw new ORPCError('CONFLICT', {
        message: 'The selected News or Documents tag no longer exists.',
      })
  }
}

const publicContent = os.public.content.handler(async ({ context }) => {
  assertFeatureEnabled(context)
  const content = await context.genderEqualityRepository.publicContent(
    context.now,
  )
  return {
    ...content,
    relatedNews: featureEnabled(context, 'news') ? content.relatedNews : [],
    relatedDocuments: featureEnabled(context, 'documents')
      ? content.relatedDocuments
      : [],
  }
})

const adminOverview = os.admin.overview.handler(async ({ context }) => {
  assertFeatureEnabled(context)
  assertPermission(context, genderEqualityFeatureDefinition.permissions.read)
  const data = await context.genderEqualityRepository.adminData()
  return {
    sections: [...data.sections],
    settings: data.settings,
    newsTags: [...data.newsTags],
    documentTags: [...data.documentTags],
    dependencies: {
      newsEnabled: featureEnabled(context, 'news'),
      documentsEnabled: featureEnabled(context, 'documents'),
    },
  }
})

const updateSection = os.admin.updateSection.handler(
  async ({ context, input }): Promise<GenderEqualityAdminSection> => {
    assertFeatureEnabled(context)
    assertPermission(context, genderEqualityFeatureDefinition.permissions.write)
    const body = sanitizeRichText(input.body)
    return returnMutation(
      await context.genderEqualityRepository.updateSection(
        {
          ...input,
          body: body.document,
          bodyHtml: body.html,
        },
        createMutation(context),
      ),
    )
  },
)

const updateSettings = os.admin.updateSettings.handler(
  async ({ context, input }): Promise<GenderEqualitySettings> => {
    assertFeatureEnabled(context)
    assertPermission(context, genderEqualityFeatureDefinition.permissions.write)
    const current = (await context.genderEqualityRepository.adminData())
      .settings
    const assignsUnavailableNews =
      input.newsTagId !== null &&
      input.newsTagId !== current.newsTagId &&
      !featureEnabled(context, 'news')
    const assignsUnavailableDocuments =
      input.documentsTagId !== null &&
      input.documentsTagId !== current.documentsTagId &&
      !featureEnabled(context, 'documents')
    if (assignsUnavailableNews || assignsUnavailableDocuments) {
      throw new ORPCError('CONFLICT', {
        message: 'Enable the related feature before selecting its tag.',
      })
    }
    return returnMutation(
      await context.genderEqualityRepository.updateSettings(
        input,
        createMutation(context),
      ),
    )
  },
)

export const genderEqualityRouter = os.router({
  public: { content: publicContent },
  admin: {
    overview: adminOverview,
    updateSection,
    updateSettings,
  },
})
