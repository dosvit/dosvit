import type { PetitionsTestFixture } from '@dosvit/petitions/server/test-fixture'
import { deterministicTestObjectSha256 } from '@dosvit/stored-objects/test-fixture-content'

import { assertCanonicalRows } from './seed-verification'
import type {
  petitionCategories,
  petitionFiles,
  petitionHelp,
  petitionLifecycleEvents,
  petitionNotificationDeliveries,
  petitionOutboxIntents,
  petitionReceptionContacts,
  petitionReceptionPoints,
  petitionReceptionSchedules,
  petitionSettings,
  petitionSettingsDocuments,
  petitionSettingsNews,
  petitionState,
  petitions,
  petitionVotes,
  storedObjects,
} from './tenant/schema'

type SelectRow<Table extends { readonly $inferSelect: unknown }> =
  Table['$inferSelect']

export type PetitionsSeedRows = {
  readonly settings: readonly SelectRow<typeof petitionSettings>[]
  readonly state: readonly SelectRow<typeof petitionState>[]
  readonly help: readonly SelectRow<typeof petitionHelp>[]
  readonly categories: readonly SelectRow<typeof petitionCategories>[]
  readonly receptionPoints: readonly SelectRow<typeof petitionReceptionPoints>[]
  readonly receptionSchedules: readonly SelectRow<
    typeof petitionReceptionSchedules
  >[]
  readonly receptionContacts: readonly SelectRow<
    typeof petitionReceptionContacts
  >[]
  readonly petitions: readonly SelectRow<typeof petitions>[]
  readonly settingsNews: readonly SelectRow<typeof petitionSettingsNews>[]
  readonly settingsDocuments: readonly SelectRow<
    typeof petitionSettingsDocuments
  >[]
  readonly files: readonly SelectRow<typeof petitionFiles>[]
  readonly votes: readonly SelectRow<typeof petitionVotes>[]
  readonly lifecycleEvents: readonly SelectRow<typeof petitionLifecycleEvents>[]
  readonly notifications: readonly SelectRow<
    typeof petitionNotificationDeliveries
  >[]
  readonly outbox: readonly SelectRow<typeof petitionOutboxIntents>[]
  readonly objects: readonly SelectRow<typeof storedObjects>[]
}

const assertRowsMatch = (
  table: string,
  actual: readonly Readonly<Record<string, unknown>>[],
  expected: readonly Readonly<Record<string, unknown>>[],
): void => assertCanonicalRows('Petitions', table, actual, expected)

export const assertPetitionsSeed = (input: {
  readonly fixture: PetitionsTestFixture
  readonly rows: PetitionsSeedRows
}): void => {
  const { fixture, rows } = input
  const timestamp = fixture.settings.createdAt

  assertRowsMatch('settings', rows.settings, [
    {
      singleton: true,
      requiredSignatureCount: fixture.settings.requiredSignatureCount,
      signatureDurationDays: fixture.settings.signatureDurationDays,
      profileRequirements: fixture.settings.profileRequirements,
      consentContent: fixture.settings.consent.content,
      consentContentHtml: fixture.settings.consent.contentHtml,
      consentVersion: fixture.settings.consent.version,
      consentEffectiveAt: fixture.settings.consent.effectiveAt,
      moderationReminderHours: fixture.settings.moderationReminderHours,
      responseReminderHours: fixture.settings.responseReminderHours,
      revision: fixture.settings.revision,
      createdAt: fixture.settings.createdAt,
      updatedAt: fixture.settings.updatedAt,
    },
  ])
  assertRowsMatch('state', rows.state, [
    { singleton: true, numberSequence: fixture.numberSequence },
  ])
  assertRowsMatch('help', rows.help, [
    {
      singleton: true,
      content: fixture.help.content,
      contentHtml: fixture.help.contentHtml,
      version: fixture.help.version,
      effectiveAt: fixture.help.effectiveAt,
      revision: fixture.help.revision,
      createdAt: fixture.help.createdAt,
      updatedAt: fixture.help.updatedAt,
    },
  ])
  assertRowsMatch('categories', rows.categories, fixture.categories)
  assertRowsMatch(
    'reception points',
    rows.receptionPoints,
    fixture.receptionPoints.map((point) => ({
      id: point.id,
      name: point.name,
      address: point.address,
      isActive: point.isActive,
      position: point.position,
      revision: point.revision,
      createdAt: point.createdAt,
      updatedAt: point.updatedAt,
    })),
  )
  assertRowsMatch(
    'reception schedules',
    rows.receptionSchedules,
    fixture.receptionPoints.flatMap((point) =>
      point.schedules.map((schedule) => ({
        id: schedule.id,
        receptionPointId: point.id,
        displayDays: schedule.displayDays,
        displayTime: schedule.displayTime,
        normalizedDay: schedule.normalizedDay,
        startsAt: schedule.startsAt,
        endsAt: schedule.endsAt,
        position: schedule.position,
      })),
    ),
  )
  assertRowsMatch(
    'reception contacts',
    rows.receptionContacts,
    fixture.receptionPoints.flatMap((point) =>
      point.contacts.map((contact) => ({
        id: contact.id,
        receptionPointId: point.id,
        kind: contact.kind,
        value: contact.value,
        position: contact.position,
      })),
    ),
  )
  assertRowsMatch(
    'petitions',
    rows.petitions,
    fixture.petitions.map((petition) => ({
      id: petition.id,
      number: petition.number,
      source: petition.source,
      lifecycle: petition.lifecycle,
      categoryId: petition.categoryId,
      title: petition.title,
      authorActorId: petition.author.actorId,
      authorDisplayName: petition.author.displayName,
      authorEmail: petition.author.email,
      authorPhone: petition.author.phone,
      submittedByActorId: petition.submittedBy.actorId,
      submittedByDisplayName: petition.submittedBy.displayName,
      submittedByEmail: petition.submittedBy.email,
      submittedByPhone: petition.submittedBy.phone,
      body: petition.body,
      bodyHtml: petition.bodyHtml,
      bodyText: petition.bodyText,
      response: petition.response,
      responseHtml: petition.responseHtml,
      responseText: petition.responseText,
      responsibleKind: petition.responsible?.kind ?? null,
      responsibleReferenceId: petition.responsible?.referenceId ?? null,
      responsibleCommunityUnitId:
        petition.responsible?.kind === 'community-structure-unit' &&
        !petition.responsible.isHistorical
          ? petition.responsible.referenceId
          : null,
      responsibleEnterpriseId:
        petition.responsible?.kind === 'enterprise' &&
        !petition.responsible.isHistorical
          ? petition.responsible.referenceId
          : null,
      responsibleTitle: petition.responsible?.title ?? null,
      responsiblePublicPath: petition.responsible?.publicPath ?? null,
      responsibleIsHistorical: petition.responsible?.isHistorical ?? null,
      requiredSignatureCount: petition.requiredSignatureCount,
      signatureDurationDays: petition.signatureDurationDays,
      publishedAt: petition.publishedAt,
      signatureDeadlineAt: petition.signatureDeadlineAt,
      answeredAt: petition.answeredAt,
      revision: petition.revision,
      createdAt: petition.createdAt,
      updatedAt: petition.updatedAt,
    })),
  )
  assertRowsMatch(
    'settings news',
    rows.settingsNews,
    fixture.settings.relatedNewsIds.map((newsArticleId, position) => ({
      settingsSingleton: true,
      newsArticleId,
      position,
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
    fixture.petitions.flatMap((petition) =>
      petition.files.map((file) => ({
        id: file.relationId,
        petitionId: petition.id,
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
    'votes',
    rows.votes,
    fixture.petitions.flatMap((petition) =>
      petition.votes.map((vote) => ({
        petitionId: petition.id,
        actorId: vote.actor.actorId,
        actorSnapshot: vote.actor,
        signedAt: vote.signedAt,
        consentVersion: vote.consentVersion,
        imported: vote.imported,
      })),
    ),
  )
  assertRowsMatch(
    'lifecycle events',
    rows.lifecycleEvents,
    fixture.petitions.flatMap((petition) =>
      petition.history.map((event, position) => ({
        id: event.id,
        petitionId: petition.id,
        position,
        fromLifecycle: event.from,
        toLifecycle: event.to,
        actor: event.actor,
        reason: event.reason,
        imported: event.imported,
        createdAt: event.createdAt,
      })),
    ),
  )
  assertRowsMatch('notifications', rows.notifications, fixture.notifications)
  assertRowsMatch('outbox', rows.outbox, fixture.outboxIntents ?? [])
  assertRowsMatch(
    'stored objects',
    rows.objects,
    fixture.storedObjects
      .filter((object) => object.ownerFeature === 'petitions')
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
