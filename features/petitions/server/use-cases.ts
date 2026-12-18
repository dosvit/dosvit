import type {
  PetitionCreateForMember,
  PetitionCreateMine,
  PetitionSettingsWrite,
  PetitionUpdateContent,
  PetitionWriteDocument,
} from '@dosvit/contracts/petitions'
import { sanitizeRichText } from '@dosvit/rich-text'

import { petitionsFeatureDefinition } from '../definition'
import type { PetitionsActor, PetitionsServerContext } from './context'
import type {
  PetitionAdminListInput,
  PetitionAnswerInput,
  PetitionCategoryUpdate,
  PetitionCategoryWrite,
  PetitionHelp,
  PetitionMemberListInput,
  PetitionNotificationListInput,
  PetitionPublicListInput,
  PetitionReceptionPointUpdate,
  PetitionReceptionPointWrite,
  PetitionSignerListInput,
  PreparedPetitionAnswer,
  PreparedPetitionContent,
  PreparedPetitionHelp,
  PreparedPetitionSettings,
} from './model'
import type {
  PetitionsFailure,
  PetitionsMutation,
  PetitionsResult,
} from './repository'

export type PetitionsUseCaseErrorCode =
  | 'NOT_FOUND'
  | 'FEATURE_DISABLED'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'CONFLICT'

export class PetitionsUseCaseError extends Error {
  readonly code: PetitionsUseCaseErrorCode

  constructor(code: PetitionsUseCaseErrorCode, message: string) {
    super(message)
    this.name = 'PetitionsUseCaseError'
    this.code = code
  }
}

const documentText = (document: PetitionWriteDocument): string => {
  const fragments: string[] = []
  const visit = (value: unknown): void => {
    if (typeof value !== 'object' || value === null) return
    if ('text' in value && typeof value.text === 'string') {
      fragments.push(value.text)
    }
    if ('content' in value && Array.isArray(value.content)) {
      for (const child of value.content) visit(child)
      fragments.push(' ')
    }
  }
  visit(document)
  return fragments.join('').replace(/\s+/gu, ' ').trim()
}

const prepareContent = (
  input: PetitionCreateMine | PetitionCreateForMember | PetitionUpdateContent,
): PreparedPetitionContent => {
  const body = sanitizeRichText(input.body)
  return {
    title: input.title,
    categoryId: input.categoryId,
    body: body.document,
    bodyHtml: body.html,
    bodyText: documentText(body.document),
    coverObjectId: input.coverObjectId,
    gallery: structuredClone(input.gallery),
    documents: structuredClone(input.documents),
  }
}

const prepareSettings = (
  input: PetitionSettingsWrite,
): PreparedPetitionSettings => {
  const consent = sanitizeRichText(input.consent.content)
  return {
    requiredSignatureCount: input.requiredSignatureCount,
    signatureDurationDays: input.signatureDurationDays,
    profileRequirements: structuredClone(input.profileRequirements),
    consent: {
      content: consent.document,
      contentHtml: consent.html,
      version: input.consent.version,
      effectiveAt: input.consent.effectiveAt,
    },
    relatedNewsIds: [...input.relatedNewsIds],
    relatedDocumentIds: [...input.relatedDocumentIds],
    moderationReminderHours: input.moderationReminderHours,
    responseReminderHours: input.responseReminderHours,
  }
}

const prepareHelp = (
  input: Omit<
    PetitionHelp,
    'contentHtml' | 'revision' | 'createdAt' | 'updatedAt'
  >,
): PreparedPetitionHelp => {
  const content = sanitizeRichText(input.content)
  return {
    content: content.document,
    contentHtml: content.html,
    version: input.version,
    effectiveAt: input.effectiveAt,
  }
}

const prepareAnswer = (input: PetitionAnswerInput): PreparedPetitionAnswer => {
  const response = sanitizeRichText(input.response)
  return {
    id: input.id,
    expectedRevision: input.expectedRevision,
    response: response.document,
    responseHtml: response.html,
    responseText: documentText(response.document),
    responsible: structuredClone(input.responsible),
    responseAttachments: structuredClone(input.responseAttachments),
  }
}

const failureError = (failure: PetitionsFailure): PetitionsUseCaseError => {
  switch (failure.kind) {
    case 'not-found':
    case 'reference-not-found':
      return new PetitionsUseCaseError(
        'NOT_FOUND',
        'The Petition record or reference was not found.',
      )
    case 'forbidden':
      return new PetitionsUseCaseError(
        'FORBIDDEN',
        'The Petition belongs to another municipality member.',
      )
    case 'revision-conflict':
      return new PetitionsUseCaseError(
        'CONFLICT',
        'The record was changed by another request.',
      )
    case 'deadline-not-reached':
      return new PetitionsUseCaseError(
        'CONFLICT',
        'The stored signature deadline has not been reached.',
      )
    case 'deadline-passed':
      return new PetitionsUseCaseError(
        'CONFLICT',
        'The stored signature deadline has passed.',
      )
    case 'consent-conflict':
      return new PetitionsUseCaseError(
        'CONFLICT',
        'The displayed consent version is no longer current.',
      )
    case 'already-signed':
      return new PetitionsUseCaseError(
        'CONFLICT',
        'This municipality actor has already signed the Petition.',
      )
    case 'author-cannot-sign':
      return new PetitionsUseCaseError(
        'CONFLICT',
        'The Petition author cannot sign under the current policy.',
      )
    case 'profile-ineligible':
      return new PetitionsUseCaseError(
        'CONFLICT',
        'The municipality profile does not satisfy signature requirements.',
      )
    case 'file-invalid':
      return new PetitionsUseCaseError(
        'CONFLICT',
        'A stored object is unavailable, cross-municipality, or invalid for its role.',
      )
    case 'export-limit':
      return new PetitionsUseCaseError(
        'CONFLICT',
        'The signer export exceeds the supported row or file-size limit.',
      )
    case 'export-unavailable':
      return new PetitionsUseCaseError(
        'CONFLICT',
        'Private signer exports are unavailable in this environment.',
      )
    case 'inactive-category':
    case 'invalid-state':
    case 'dictionary-conflict':
    case 'nested-id-conflict':
    case 'body-empty':
    case 'notification-state-conflict':
      return new PetitionsUseCaseError(
        'CONFLICT',
        'The requested Petition operation conflicts with current data.',
      )
  }
}

const unwrap = <T>(result: PetitionsResult<T>): T => {
  if (result.kind === 'ok') return result.value
  throw failureError(result)
}

const featureEnabled = (context: PetitionsServerContext): boolean =>
  context.municipality.enabledFeatureKeys.includes(
    petitionsFeatureDefinition.key,
  )

const repositoryBoundToContext = (context: PetitionsServerContext): boolean =>
  context.petitionsRepository.municipalityId === context.municipality.id

const assertPublicEnabled = (context: PetitionsServerContext): void => {
  if (!repositoryBoundToContext(context) || !featureEnabled(context)) {
    throw new PetitionsUseCaseError('NOT_FOUND', 'Petitions is unavailable.')
  }
}

const assertAdminEnabled = (context: PetitionsServerContext): void => {
  if (!repositoryBoundToContext(context)) {
    throw new PetitionsUseCaseError(
      'FORBIDDEN',
      'The Petitions repository is bound to another municipality.',
    )
  }
  if (!featureEnabled(context)) {
    throw new PetitionsUseCaseError(
      'FEATURE_DISABLED',
      'Petitions is disabled for this municipality.',
    )
  }
}

const member = (context: PetitionsServerContext): PetitionsActor => {
  if (!context.actor) {
    throw new PetitionsUseCaseError(
      'UNAUTHORIZED',
      'Authentication is required.',
    )
  }
  const expectedOrganization = context.municipality.organizationId
  if (
    expectedOrganization === null ||
    context.actor.organizationId !== expectedOrganization
  ) {
    throw new PetitionsUseCaseError(
      'FORBIDDEN',
      'Municipality organization membership is required.',
    )
  }
  return context.actor
}

const permitted = (
  context: PetitionsServerContext,
  permission: string,
): PetitionsActor => {
  const actor = member(context)
  if (!actor.scopes.includes(permission)) {
    throw new PetitionsUseCaseError(
      'FORBIDDEN',
      `Permission ${permission} is required.`,
    )
  }
  return actor
}

const mutationFor = (
  context: PetitionsServerContext,
  actor: PetitionsActor,
): PetitionsMutation => ({
  actor: {
    actorId: actor.actorId,
    displayName: actor.displayName ?? 'Вигаданий користувач',
    email: actor.email,
    phone: actor.phone,
    municipalityId: context.municipality.id,
    subject: actor.subject,
    organizationId: actor.organizationId,
  },
  requestId: context.requestId,
  occurredAt: context.now,
})

export const createPetitionsUseCases = (context: PetitionsServerContext) => {
  const repository = context.petitionsRepository

  const requestPetitionProjection = async (
    action:
      | 'create-member'
      | 'create-admin'
      | 'update-content'
      | 'publish'
      | 'reject'
      | 'complete-collection'
      | 'answer'
      | 'sign',
    targetId: string,
  ): Promise<void> => {
    await context.petitionsSearchPublisher?.requestPetitionProjection({
      municipalityId: context.municipality.id,
      requestId: context.requestId,
      action,
      targetId,
    })
  }

  const requestPetitionsRebuild = async (
    action: 'create-category' | 'update-category' | 'set-category-active',
    targetId: string,
  ): Promise<void> => {
    await context.petitionsSearchPublisher?.requestPetitionsRebuild({
      municipalityId: context.municipality.id,
      requestId: context.requestId,
      action,
      targetId,
    })
  }

  const readAdmin = (): PetitionsActor => {
    assertAdminEnabled(context)
    return permitted(context, petitionsFeatureDefinition.permissions.readAdmin)
  }
  const moderate = (): PetitionsActor => {
    assertAdminEnabled(context)
    return permitted(context, petitionsFeatureDefinition.permissions.moderate)
  }
  const answer = (): PetitionsActor => {
    assertAdminEnabled(context)
    return permitted(context, petitionsFeatureDefinition.permissions.answer)
  }
  const configure = (): PetitionsActor => {
    assertAdminEnabled(context)
    return permitted(context, petitionsFeatureDefinition.permissions.configure)
  }
  const dictionaries = (): PetitionsActor => {
    assertAdminEnabled(context)
    return permitted(
      context,
      petitionsFeatureDefinition.permissions.dictionaries,
    )
  }

  return {
    public: {
      activeCategories: async () => {
        assertPublicEnabled(context)
        return repository.listActiveCategories()
      },
      overview: async () => {
        assertPublicEnabled(context)
        return repository.overview(context.now)
      },
      list: async (input: PetitionPublicListInput) => {
        assertPublicEnabled(context)
        return repository.listPublic(input, context.now)
      },
      get: async (id: string) => {
        assertPublicEnabled(context)
        const petition = await repository.findPublic(id, context.now)
        if (!petition) {
          throw new PetitionsUseCaseError(
            'NOT_FOUND',
            'Public Petition was not found.',
          )
        }
        return petition
      },
      rules: async () => {
        assertPublicEnabled(context)
        return repository.getPublicHelp()
      },
      download: async (relationId: string) => {
        assertPublicEnabled(context)
        const download = await repository.downloadPublic(
          relationId,
          context.now,
        )
        if (!download) {
          throw new PetitionsUseCaseError(
            'NOT_FOUND',
            'Public Petition file was not found.',
          )
        }
        return download
      },
    },
    member: {
      listMine: async (input: PetitionMemberListInput) => {
        assertPublicEnabled(context)
        const actor = member(context)
        return repository.listMine(actor.actorId, input)
      },
      listSigned: async (input: PetitionMemberListInput) => {
        assertPublicEnabled(context)
        const actor = member(context)
        return repository.listSigned(actor.actorId, input)
      },
      getMine: async (id: string) => {
        assertPublicEnabled(context)
        const actor = member(context)
        return unwrap(await repository.findMine(actor.actorId, id))
      },
      createMine: async (input: PetitionCreateMine) => {
        assertPublicEnabled(context)
        const actor = permitted(
          context,
          petitionsFeatureDefinition.permissions.submit,
        )
        const saved = unwrap(
          await repository.createMine(
            prepareContent(input),
            mutationFor(context, actor),
          ),
        )
        await requestPetitionProjection('create-member', saved.id)
        return saved
      },
      signatureState: async (petitionId: string) => {
        assertPublicEnabled(context)
        const actor = member(context)
        return unwrap(
          await repository.signatureState(
            petitionId,
            actor.actorId,
            context.now,
          ),
        )
      },
      sign: async (petitionId: string, consentVersion: string) => {
        assertPublicEnabled(context)
        const actor = permitted(
          context,
          petitionsFeatureDefinition.permissions.sign,
        )
        const saved = unwrap(
          await repository.sign(
            petitionId,
            consentVersion,
            mutationFor(context, actor),
          ),
        )
        await requestPetitionProjection('sign', petitionId)
        return saved
      },
      downloadMine: async (relationId: string) => {
        assertPublicEnabled(context)
        const actor = member(context)
        return unwrap(
          await repository.downloadMine(actor.actorId, relationId, context.now),
        )
      },
    },
    admin: {
      references: async () => {
        readAdmin()
        return repository.adminReferences()
      },
      list: async (input: PetitionAdminListInput) => {
        readAdmin()
        return repository.listAdmin(input)
      },
      get: async (id: string) => {
        readAdmin()
        const petition = await repository.findAdmin(id)
        if (!petition) {
          throw new PetitionsUseCaseError(
            'NOT_FOUND',
            'Petition was not found.',
          )
        }
        return petition
      },
      createForMember: async (input: PetitionCreateForMember) => {
        const actor = moderate()
        const saved = unwrap(
          await repository.createForMember(
            input.memberProfileId,
            prepareContent(input),
            mutationFor(context, actor),
          ),
        )
        await requestPetitionProjection('create-admin', saved.id)
        return saved
      },
      updateContent: async (input: PetitionUpdateContent) => {
        const actor = moderate()
        const saved = unwrap(
          await repository.updateContent(
            input.id,
            input.expectedRevision,
            prepareContent(input),
            mutationFor(context, actor),
          ),
        )
        await requestPetitionProjection('update-content', saved.id)
        return saved
      },
      publish: async (input: {
        readonly id: string
        readonly expectedRevision: number
      }) => {
        const actor = moderate()
        const saved = unwrap(
          await repository.publish(
            input.id,
            input.expectedRevision,
            mutationFor(context, actor),
          ),
        )
        await requestPetitionProjection('publish', saved.id)
        return saved
      },
      reject: async (input: {
        readonly id: string
        readonly expectedRevision: number
        readonly reason: string
      }) => {
        const actor = moderate()
        const saved = unwrap(
          await repository.reject(
            input.id,
            input.expectedRevision,
            input.reason,
            mutationFor(context, actor),
          ),
        )
        await requestPetitionProjection('reject', saved.id)
        return saved
      },
      completeCollection: async (input: {
        readonly id: string
        readonly expectedRevision: number
      }) => {
        const actor = moderate()
        const saved = unwrap(
          await repository.completeCollection(
            input.id,
            input.expectedRevision,
            mutationFor(context, actor),
          ),
        )
        await requestPetitionProjection('complete-collection', saved.id)
        return saved
      },
      answer: async (input: PetitionAnswerInput) => {
        const actor = answer()
        const saved = unwrap(
          await repository.answer(
            prepareAnswer(input),
            mutationFor(context, actor),
          ),
        )
        await requestPetitionProjection('answer', saved.id)
        return saved
      },
      download: async (relationId: string) => {
        readAdmin()
        const download = await repository.downloadAdmin(relationId, context.now)
        if (!download) {
          throw new PetitionsUseCaseError('NOT_FOUND', 'File was not found.')
        }
        return download
      },
      categories: {
        list: async (includeInactive: boolean) => {
          readAdmin()
          return repository.listCategories(includeInactive)
        },
        create: async (input: PetitionCategoryWrite) => {
          const actor = dictionaries()
          const saved = unwrap(
            await repository.createCategory(input, mutationFor(context, actor)),
          )
          await requestPetitionsRebuild('create-category', saved.id)
          return saved
        },
        update: async (input: PetitionCategoryUpdate) => {
          const actor = dictionaries()
          const saved = unwrap(
            await repository.updateCategory(input, mutationFor(context, actor)),
          )
          await requestPetitionsRebuild('update-category', saved.id)
          return saved
        },
        setActive: async (
          input: { readonly id: string; readonly expectedRevision: number },
          active: boolean,
        ) => {
          const actor = dictionaries()
          const saved = unwrap(
            await repository.setCategoryActive(
              input.id,
              input.expectedRevision,
              active,
              mutationFor(context, actor),
            ),
          )
          await requestPetitionsRebuild('set-category-active', saved.id)
          return saved
        },
      },
      receptionPoints: {
        list: async (includeInactive: boolean) => {
          readAdmin()
          return repository.listReceptionPoints(includeInactive)
        },
        create: async (input: PetitionReceptionPointWrite) => {
          const actor = dictionaries()
          return unwrap(
            await repository.createReceptionPoint(
              input,
              mutationFor(context, actor),
            ),
          )
        },
        update: async (input: PetitionReceptionPointUpdate) => {
          const actor = dictionaries()
          return unwrap(
            await repository.updateReceptionPoint(
              input,
              mutationFor(context, actor),
            ),
          )
        },
        setActive: async (
          input: { readonly id: string; readonly expectedRevision: number },
          active: boolean,
        ) => {
          const actor = dictionaries()
          return unwrap(
            await repository.setReceptionPointActive(
              input.id,
              input.expectedRevision,
              active,
              mutationFor(context, actor),
            ),
          )
        },
      },
      settings: {
        get: async () => {
          readAdmin()
          return repository.getSettings()
        },
        update: async (
          expectedRevision: number,
          data: PetitionSettingsWrite,
        ) => {
          const actor = configure()
          return unwrap(
            await repository.updateSettings(
              expectedRevision,
              prepareSettings(data),
              mutationFor(context, actor),
            ),
          )
        },
      },
      help: {
        get: async () => {
          readAdmin()
          return repository.getHelp()
        },
        update: async (
          expectedRevision: number,
          data: Omit<
            PetitionHelp,
            'contentHtml' | 'revision' | 'createdAt' | 'updatedAt'
          >,
        ) => {
          const actor = configure()
          return unwrap(
            await repository.updateHelp(
              expectedRevision,
              prepareHelp(data),
              mutationFor(context, actor),
            ),
          )
        },
      },
      signers: {
        list: async (input: PetitionSignerListInput) => {
          assertAdminEnabled(context)
          permitted(context, petitionsFeatureDefinition.permissions.readSigners)
          return unwrap(await repository.listSigners(input))
        },
        export: async (petitionId: string, format: 'csv' | 'xlsx') => {
          assertAdminEnabled(context)
          const actor = permitted(
            context,
            petitionsFeatureDefinition.permissions.exportSensitive,
          )
          return unwrap(
            await repository.exportSigners(
              petitionId,
              format,
              mutationFor(context, actor),
            ),
          )
        },
      },
      statistics: async (input: PetitionAdminListInput) => {
        readAdmin()
        return repository.statistics(input)
      },
      notifications: {
        list: async (input: PetitionNotificationListInput) => {
          readAdmin()
          return repository.listNotifications(input)
        },
        retry: async (deliveryId: string) => {
          assertAdminEnabled(context)
          const actor = permitted(
            context,
            petitionsFeatureDefinition.permissions.replayNotifications,
          )
          return unwrap(
            await repository.retryNotification(
              deliveryId,
              mutationFor(context, actor),
            ),
          )
        },
      },
    },
  }
}
