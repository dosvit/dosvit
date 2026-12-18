import type { AppealsTestFixture } from '@dosvit/appeals/server/test-fixture'
import { deterministicTestObjectSha256 } from '@dosvit/stored-objects/test-fixture-content'

import { assertCanonicalRows } from './seed-verification'
import type {
  appealFiles,
  appealNotificationDeliveries,
  appealSettings,
  appealSettingsDocuments,
  appealState,
  appealStatusEvents,
  appealStatuses,
  appealStatusTransitions,
  appeals,
  appealTopics,
  storedObjects,
} from './tenant/schema'

type SelectRow<Table extends { readonly $inferSelect: unknown }> =
  Table['$inferSelect']

export type AppealsSeedRows = {
  readonly settings: readonly SelectRow<typeof appealSettings>[]
  readonly state: readonly SelectRow<typeof appealState>[]
  readonly topics: readonly SelectRow<typeof appealTopics>[]
  readonly statuses: readonly SelectRow<typeof appealStatuses>[]
  readonly transitions: readonly SelectRow<typeof appealStatusTransitions>[]
  readonly appeals: readonly SelectRow<typeof appeals>[]
  readonly settingsDocuments: readonly SelectRow<
    typeof appealSettingsDocuments
  >[]
  readonly files: readonly SelectRow<typeof appealFiles>[]
  readonly statusEvents: readonly SelectRow<typeof appealStatusEvents>[]
  readonly notifications: readonly SelectRow<
    typeof appealNotificationDeliveries
  >[]
  readonly objects: readonly SelectRow<typeof storedObjects>[]
}

const assertRowsMatch = (
  table: string,
  actual: readonly Readonly<Record<string, unknown>>[],
  expected: readonly Readonly<Record<string, unknown>>[],
): void => assertCanonicalRows('Appeals', table, actual, expected)

export const assertAppealsSeed = (input: {
  readonly fixture: AppealsTestFixture
  readonly rows: AppealsSeedRows
}): void => {
  const { fixture, rows } = input
  const timestamp = fixture.settings.createdAt

  assertRowsMatch('settings', rows.settings, [
    {
      singleton: true,
      profileRequirements: fixture.settings.profileRequirements,
      rulesContent: fixture.settings.rules.content,
      rulesContentHtml: fixture.settings.rules.contentHtml,
      rulesVersion: fixture.settings.rules.version,
      rulesEffectiveAt: fixture.settings.rules.effectiveAt,
      termsContent: fixture.settings.terms.content,
      termsContentHtml: fixture.settings.terms.contentHtml,
      termsVersion: fixture.settings.terms.version,
      termsEffectiveAt: fixture.settings.terms.effectiveAt,
      reminderAfterHours: fixture.settings.reminderAfterHours,
      revision: fixture.settings.revision,
      createdAt: fixture.settings.createdAt,
      updatedAt: fixture.settings.updatedAt,
    },
  ])
  assertRowsMatch('state', rows.state, [
    {
      singleton: true,
      numberSequence: fixture.numberSequence,
      workflowRevision: fixture.workflowRevision,
    },
  ])
  assertRowsMatch('topics', rows.topics, fixture.topics)
  assertRowsMatch('statuses', rows.statuses, fixture.statuses)
  assertRowsMatch('transitions', rows.transitions, fixture.transitionRules)
  assertRowsMatch(
    'appeals',
    rows.appeals,
    fixture.appeals.map((appeal) => ({
      id: appeal.id,
      number: appeal.number,
      source: appeal.source,
      type: appeal.type,
      isPublic: appeal.isPublic,
      topicId: appeal.topicId,
      statusId: appeal.statusId,
      authorActorId: appeal.author.actorId,
      authorDisplayName: appeal.author.displayName,
      authorEmail: appeal.author.email,
      authorPhone: appeal.author.phone,
      submittedByActorId: appeal.submittedBy.actorId,
      submittedByDisplayName: appeal.submittedBy.displayName,
      submittedByEmail: appeal.submittedBy.email,
      submittedByPhone: appeal.submittedBy.phone,
      body: appeal.body,
      bodyHtml: appeal.bodyHtml,
      bodyText: appeal.bodyText,
      response: appeal.response,
      responseHtml: appeal.responseHtml,
      responseText: appeal.responseText,
      address: appeal.address,
      responsibleKind: appeal.responsible?.kind ?? null,
      responsibleReferenceId: appeal.responsible?.referenceId ?? null,
      responsibleCommunityUnitId:
        appeal.responsible?.kind === 'community-structure-unit' &&
        !appeal.responsible.isHistorical
          ? appeal.responsible.referenceId
          : null,
      responsibleEnterpriseId:
        appeal.responsible?.kind === 'enterprise' &&
        !appeal.responsible.isHistorical
          ? appeal.responsible.referenceId
          : null,
      responsibleTitle: appeal.responsible?.title ?? null,
      responsiblePublicPath: appeal.responsible?.publicPath ?? null,
      responsibleIsHistorical: appeal.responsible?.isHistorical ?? null,
      revision: appeal.revision,
      createdAt: appeal.createdAt,
      updatedAt: appeal.updatedAt,
    })),
  )
  assertRowsMatch(
    'settings documents',
    rows.settingsDocuments,
    fixture.settings.relatedDocumentIds.map((documentId, position) => ({
      settingsSingleton: true,
      documentId,
      position,
    })),
  )
  assertRowsMatch(
    'files',
    rows.files,
    fixture.appeals.flatMap((appeal) =>
      appeal.files.map((file) => ({
        id: file.relationId,
        appealId: appeal.id,
        objectId: file.objectId,
        role: file.role,
        title: file.title,
        position: file.position,
        originalName: file.originalName,
        mediaType: file.mediaType,
        byteSize: file.byteSize,
      })),
    ),
  )
  assertRowsMatch(
    'status events',
    rows.statusEvents,
    fixture.appeals.flatMap((appeal) =>
      appeal.history.map((event, position) => ({
        id: event.id,
        appealId: appeal.id,
        position,
        fromStatus: event.fromStatus,
        toStatus: event.toStatus,
        actor: event.actor,
        reason: event.reason,
        createdAt: event.createdAt,
        imported: event.imported,
      })),
    ),
  )
  assertRowsMatch('notifications', rows.notifications, fixture.notifications)
  assertRowsMatch(
    'stored objects',
    rows.objects,
    fixture.storedObjects
      .filter((object) => object.ownerFeature === 'appeals')
      .map((object) => ({
        id: object.id,
        municipalityId: object.municipalityId,
        ownerFeature: object.ownerFeature,
        objectKey: object.objectKey,
        originalName: object.originalName,
        mediaType: object.mediaType,
        sizeBytes: object.byteSize,
        sha256: deterministicTestObjectSha256({
          objectId: object.id,
          ownerFeature: object.ownerFeature,
          originalName: object.originalName,
          mediaType: object.mediaType,
          sizeBytes: object.byteSize,
        }),
        state: object.state,
        createdAt: timestamp,
        readyAt: object.state === 'ready' ? timestamp : null,
        retiredAt: object.state === 'retired' ? timestamp : null,
        deletedAt: object.state === 'deleted' ? timestamp : null,
      })),
  )
}
