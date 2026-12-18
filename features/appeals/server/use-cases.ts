import type {
  AppealCreateForMember,
  AppealCreateMine,
  AppealSettingsWrite,
  AppealUpdateContent,
  AppealWriteDocument,
} from '@dosvit/contracts/appeals'
import { sanitizeRichText } from '@dosvit/rich-text'

import { appealsFeatureDefinition } from '../definition'
import type { AppealsActor, AppealsServerContext } from './context'
import type {
  AppealAdminListInput,
  AppealDictionaryKind,
  AppealExportInput,
  AppealNotificationListInput,
  AppealPublicListInput,
  AppealTransitionInput,
  AppealTransitionRuleWrite,
} from './model'
import type {
  AppealContentCommand,
  AppealDictionaryUpdate,
  AppealDictionaryWrite,
  AppealsFailure,
  AppealsMutation,
  AppealsResult,
  AppealTransitionCommand,
} from './repository'

export type AppealsUseCaseErrorCode =
  | 'NOT_FOUND'
  | 'FEATURE_DISABLED'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'CONFLICT'

export class AppealsUseCaseError extends Error {
  readonly code: AppealsUseCaseErrorCode

  constructor(code: AppealsUseCaseErrorCode, message: string) {
    super(message)
    this.name = 'AppealsUseCaseError'
    this.code = code
  }
}

const documentText = (document: AppealWriteDocument): string => {
  const fragments: string[] = []
  const visit = (value: unknown): void => {
    if (typeof value !== 'object' || value === null) {
      return
    }
    if ('text' in value && typeof value.text === 'string') {
      fragments.push(value.text)
    }
    if ('content' in value && Array.isArray(value.content)) {
      for (const child of value.content) {
        visit(child)
      }
      fragments.push(' ')
    }
  }
  visit(document)
  return fragments.join('').replace(/\s+/gu, ' ').trim()
}

const unwrap = <T>(result: AppealsResult<T>): T => {
  if (result.kind === 'ok') {
    return result.value
  }
  throw failureError(result)
}

const failureError = (failure: AppealsFailure): AppealsUseCaseError => {
  switch (failure.kind) {
    case 'not-found':
    case 'reference-not-found':
      return new AppealsUseCaseError(
        'NOT_FOUND',
        'The Appeal record or reference was not found.',
      )
    case 'forbidden':
      return new AppealsUseCaseError(
        'FORBIDDEN',
        'The Appeal belongs to another municipality member.',
      )
    case 'revision-conflict':
      return new AppealsUseCaseError(
        'CONFLICT',
        'The record was changed by another request.',
      )
    case 'profile-incomplete':
      return new AppealsUseCaseError(
        'CONFLICT',
        'The municipality profile does not satisfy submission requirements.',
      )
    case 'file-invalid':
      return new AppealsUseCaseError(
        'CONFLICT',
        'A file is unavailable, belongs to another feature, or violates policy.',
      )
    case 'body-empty':
      return new AppealsUseCaseError(
        'CONFLICT',
        'Appeal content must contain visible text.',
      )
    case 'export-limit':
      return new AppealsUseCaseError(
        'CONFLICT',
        'The Appeal export exceeds the supported row or file-size limit.',
      )
    case 'export-unavailable':
      return new AppealsUseCaseError(
        'CONFLICT',
        'Private Appeal exports are unavailable in this environment.',
      )
    case 'inactive-reference':
    case 'invalid-state':
    case 'dictionary-conflict':
    case 'dictionary-in-use':
      return new AppealsUseCaseError(
        'CONFLICT',
        'The requested Appeal state change conflicts with current data.',
      )
  }
}

const prepareContent = (
  input: AppealCreateMine | AppealCreateForMember | AppealUpdateContent,
): AppealContentCommand => {
  const body = sanitizeRichText(input.body)
  return {
    type: input.type,
    topicId: input.topicId,
    isPublic: input.isPublic,
    body: body.document,
    bodyHtml: body.html,
    bodyText: documentText(body.document),
    address: structuredClone(input.address),
    coverObjectId: input.coverObjectId,
    gallery: structuredClone(input.gallery),
    videos: structuredClone(input.videos),
    documents: structuredClone(input.documents),
  }
}

const featureEnabled = (context: AppealsServerContext): boolean =>
  context.municipality.enabledFeatureKeys.includes(appealsFeatureDefinition.key)

const assertPublicEnabled = (context: AppealsServerContext): void => {
  if (!featureEnabled(context)) {
    throw new AppealsUseCaseError('NOT_FOUND', 'Appeals is unavailable.')
  }
}

const assertAdminEnabled = (context: AppealsServerContext): void => {
  if (!featureEnabled(context)) {
    throw new AppealsUseCaseError(
      'FEATURE_DISABLED',
      'Appeals is disabled for this municipality.',
    )
  }
}

const member = (context: AppealsServerContext): AppealsActor => {
  if (!context.actor) {
    throw new AppealsUseCaseError('UNAUTHORIZED', 'Authentication is required.')
  }
  if (
    context.municipality.organizationId === null ||
    context.actor.organizationId !== context.municipality.organizationId
  ) {
    throw new AppealsUseCaseError(
      'FORBIDDEN',
      'Municipality organization membership is required.',
    )
  }
  return context.actor
}

const permitted = (
  context: AppealsServerContext,
  permission: string,
): AppealsActor => {
  const actor = member(context)
  if (!actor.scopes.includes(permission)) {
    throw new AppealsUseCaseError(
      'FORBIDDEN',
      `Permission ${permission} is required.`,
    )
  }
  return actor
}

const mutationFor = (
  context: AppealsServerContext,
  actor: AppealsActor,
): AppealsMutation => ({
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

export const createAppealsUseCases = (context: AppealsServerContext) => {
  const repository = context.appealsRepository

  const requestAppealProjection = async (
    action: 'create-member' | 'create-admin' | 'update-content' | 'transition',
    targetId: string,
  ): Promise<void> => {
    await context.appealsSearchPublisher?.requestAppealProjection({
      municipalityId: context.municipality.id,
      requestId: context.requestId,
      action,
      targetId,
    })
  }

  const requestAppealsRebuild = async (
    action:
      | 'create-topic'
      | 'update-topic'
      | 'set-topic-active'
      | 'create-status'
      | 'update-status'
      | 'set-status-active',
    targetId: string,
  ): Promise<void> => {
    await context.appealsSearchPublisher?.requestAppealsRebuild({
      municipalityId: context.municipality.id,
      requestId: context.requestId,
      action,
      targetId,
    })
  }

  const readAdmin = (): AppealsActor => {
    assertAdminEnabled(context)
    return permitted(context, appealsFeatureDefinition.permissions.readAdmin)
  }

  const moderate = (): AppealsActor => {
    assertAdminEnabled(context)
    return permitted(context, appealsFeatureDefinition.permissions.moderate)
  }

  const dictionaryAdmin = (): AppealsActor => {
    assertAdminEnabled(context)
    return permitted(context, appealsFeatureDefinition.permissions.dictionaries)
  }

  const createDictionary = async (
    kind: AppealDictionaryKind,
    input: AppealDictionaryWrite,
  ) => {
    const actor = dictionaryAdmin()
    const saved = unwrap(
      await repository.createDictionary(
        kind,
        input,
        mutationFor(context, actor),
      ),
    )
    await requestAppealsRebuild(
      kind === 'topic' ? 'create-topic' : 'create-status',
      saved.id,
    )
    return saved
  }

  const updateDictionary = async (
    kind: AppealDictionaryKind,
    input: AppealDictionaryUpdate,
  ) => {
    const actor = dictionaryAdmin()
    const saved = unwrap(
      await repository.updateDictionary(
        kind,
        input,
        mutationFor(context, actor),
      ),
    )
    await requestAppealsRebuild(
      kind === 'topic' ? 'update-topic' : 'update-status',
      saved.id,
    )
    return saved
  }

  const setDictionaryActive = async (
    kind: AppealDictionaryKind,
    input: { readonly id: string; readonly expectedRevision: number },
    active: boolean,
  ) => {
    const actor = dictionaryAdmin()
    const saved = unwrap(
      await repository.setDictionaryActive(
        kind,
        input.id,
        input.expectedRevision,
        active,
        mutationFor(context, actor),
      ),
    )
    await requestAppealsRebuild(
      kind === 'topic' ? 'set-topic-active' : 'set-status-active',
      saved.id,
    )
    return saved
  }

  return {
    public: {
      overview: async () => {
        assertPublicEnabled(context)
        const data = await repository.overview()
        return {
          hotline: data.hotline,
          rules: {
            contentHtml: data.settings.rules.contentHtml,
            version: data.settings.rules.version,
            effectiveAt: data.settings.rules.effectiveAt,
          },
          terms: {
            contentHtml: data.settings.terms.contentHtml,
            version: data.settings.terms.version,
            effectiveAt: data.settings.terms.effectiveAt,
          },
          relatedDocuments: data.settings.relatedDocuments.slice(0, 24),
          statistics: {
            publicAppeals: data.publicAppeals,
            resolvedAppeals: data.resolvedAppeals,
          },
          latest: data.latest,
        }
      },
      topics: async () => {
        assertPublicEnabled(context)
        const topics = await repository.listDictionary('topic', false)
        return topics.flatMap((topic) =>
          'behavior' in topic || !topic.isActive
            ? []
            : [
                {
                  id: topic.id,
                  code: topic.code,
                  label: topic.label,
                  color: topic.color,
                },
              ],
        )
      },
      list: async (input: AppealPublicListInput) => {
        assertPublicEnabled(context)
        return repository.listPublic(input)
      },
      get: async (id: string) => {
        assertPublicEnabled(context)
        const appeal = await repository.findPublic(id)
        if (!appeal) {
          throw new AppealsUseCaseError(
            'NOT_FOUND',
            'Public Appeal was not found.',
          )
        }
        return appeal
      },
      rules: async () => {
        assertPublicEnabled(context)
        const settings = await repository.getSettings()
        return {
          contentHtml: settings.rules.contentHtml,
          version: settings.rules.version,
          effectiveAt: settings.rules.effectiveAt,
        }
      },
      terms: async () => {
        assertPublicEnabled(context)
        const settings = await repository.getSettings()
        return {
          contentHtml: settings.terms.contentHtml,
          version: settings.terms.version,
          effectiveAt: settings.terms.effectiveAt,
        }
      },
      download: async (relationId: string) => {
        assertPublicEnabled(context)
        const download = await repository.downloadPublic(
          relationId,
          context.now,
        )
        if (!download) {
          throw new AppealsUseCaseError(
            'NOT_FOUND',
            'Public file was not found.',
          )
        }
        return download
      },
    },
    member: {
      listMine: async (input: {
        readonly statusIds: readonly string[]
        readonly page: number
        readonly pageSize: number
      }) => {
        assertPublicEnabled(context)
        const actor = member(context)
        return repository.listMine(actor.actorId, input)
      },
      getMine: async (id: string) => {
        assertPublicEnabled(context)
        const actor = member(context)
        return unwrap(await repository.findMine(actor.actorId, id))
      },
      createMine: async (input: AppealCreateMine) => {
        assertPublicEnabled(context)
        const actor = permitted(
          context,
          appealsFeatureDefinition.permissions.submit,
        )
        const saved = unwrap(
          await repository.createMine(
            actor.actorId,
            prepareContent(input),
            mutationFor(context, actor),
          ),
        )
        await requestAppealProjection('create-member', saved.id)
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
      list: async (input: AppealAdminListInput) => {
        readAdmin()
        return repository.listAdmin(input)
      },
      get: async (id: string) => {
        readAdmin()
        const appeal = await repository.findAdmin(id)
        if (!appeal) {
          throw new AppealsUseCaseError('NOT_FOUND', 'Appeal was not found.')
        }
        return appeal
      },
      createForMember: async (input: AppealCreateForMember) => {
        const actor = moderate()
        const saved = unwrap(
          await repository.createForMember(
            input.memberProfileId,
            prepareContent(input),
            mutationFor(context, actor),
          ),
        )
        await requestAppealProjection('create-admin', saved.id)
        return saved
      },
      updateContent: async (input: AppealUpdateContent) => {
        const actor = moderate()
        const content = prepareContent(input)
        const saved = unwrap(
          await repository.updateContent(
            {
              ...input,
              body: content.body,
              bodyHtml: content.bodyHtml,
              bodyText: content.bodyText,
            },
            mutationFor(context, actor),
          ),
        )
        await requestAppealProjection('update-content', saved.id)
        return saved
      },
      transition: async (input: AppealTransitionInput) => {
        const actor = moderate()
        let command: AppealTransitionCommand
        if (input.response) {
          const response = sanitizeRichText(input.response)
          command = {
            ...input,
            response: response.document,
            responseHtml: response.html,
            responseText: documentText(response.document),
          }
        } else {
          command = {
            ...input,
            response: null,
            responseHtml: null,
            responseText: null,
          }
        }
        const saved = unwrap(
          await repository.transition(command, mutationFor(context, actor)),
        )
        await requestAppealProjection('transition', saved.id)
        return saved
      },
      download: async (relationId: string) => {
        readAdmin()
        const download = await repository.downloadAdmin(relationId, context.now)
        if (!download) {
          throw new AppealsUseCaseError(
            'NOT_FOUND',
            'Appeal file was not found.',
          )
        }
        return download
      },
      listDictionary: async (
        kind: AppealDictionaryKind,
        includeInactive: boolean,
      ) => {
        readAdmin()
        return repository.listDictionary(kind, includeInactive)
      },
      createDictionary,
      updateDictionary,
      setDictionaryActive,
      replaceWorkflow: async (
        expectedRevision: number,
        transitions: readonly AppealTransitionRuleWrite[],
      ) => {
        const actor = dictionaryAdmin()
        return unwrap(
          await repository.replaceWorkflow(
            expectedRevision,
            transitions,
            mutationFor(context, actor),
          ),
        )
      },
      getSettings: async () => {
        readAdmin()
        return repository.getSettings()
      },
      updateSettings: async (
        expectedRevision: number,
        data: AppealSettingsWrite,
      ) => {
        assertAdminEnabled(context)
        const actor = permitted(
          context,
          appealsFeatureDefinition.permissions.configure,
        )
        const rules = sanitizeRichText(data.rules.content)
        const terms = sanitizeRichText(data.terms.content)
        return unwrap(
          await repository.updateSettings(
            expectedRevision,
            {
              ...data,
              rules: {
                ...data.rules,
                content: rules.document,
                contentHtml: rules.html,
              },
              terms: {
                ...data.terms,
                content: terms.document,
                contentHtml: terms.html,
              },
            },
            mutationFor(context, actor),
          ),
        )
      },
      statistics: async (input: AppealAdminListInput) => {
        readAdmin()
        return repository.statistics(input)
      },
      exportRows: async (input: AppealExportInput) => {
        assertAdminEnabled(context)
        const actor = permitted(
          context,
          appealsFeatureDefinition.permissions.exportSensitive,
        )
        return unwrap(
          await repository.exportRows(input, mutationFor(context, actor)),
        )
      },
      listNotifications: async (input: AppealNotificationListInput) => {
        readAdmin()
        return repository.listNotifications(input)
      },
      retryNotification: async (deliveryId: string) => {
        assertAdminEnabled(context)
        const actor = permitted(
          context,
          appealsFeatureDefinition.permissions.replayNotifications,
        )
        return unwrap(
          await repository.retryNotification(
            deliveryId,
            mutationFor(context, actor),
          ),
        )
      },
    },
  }
}

export type AppealsUseCases = ReturnType<typeof createAppealsUseCases>
