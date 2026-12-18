import type { PublicDiscussionsTestFixture } from '@dosvit/public-discussions/server/test-fixture'

import { assertCanonicalRows } from './seed-verification'
import type {
  publicDiscussionActDocuments,
  publicDiscussionActLifecycleIntents,
  publicDiscussionActReactions,
  publicDiscussionActs,
  publicDiscussionActTags,
  publicDiscussionCategories,
  publicDiscussionCommentReactions,
  publicDiscussionComments,
  publicDiscussionConsultationActs,
  publicDiscussionConsultationLifecycleIntents,
  publicDiscussionConsultations,
  publicDiscussionSectionReactions,
  publicDiscussionSections,
  publicDiscussionsSettings,
  publicDiscussionTags,
  publicDiscussionTypes,
} from './tenant/schema'

type SelectRow<Table extends { readonly $inferSelect: unknown }> =
  Table['$inferSelect']

export type PublicDiscussionsSeedRows = {
  readonly settings: readonly SelectRow<typeof publicDiscussionsSettings>[]
  readonly categories: readonly SelectRow<typeof publicDiscussionCategories>[]
  readonly types: readonly SelectRow<typeof publicDiscussionTypes>[]
  readonly tags: readonly SelectRow<typeof publicDiscussionTags>[]
  readonly acts: readonly SelectRow<typeof publicDiscussionActs>[]
  readonly actLifecycleIntents: readonly SelectRow<
    typeof publicDiscussionActLifecycleIntents
  >[]
  readonly actTags: readonly SelectRow<typeof publicDiscussionActTags>[]
  readonly actDocuments: readonly SelectRow<
    typeof publicDiscussionActDocuments
  >[]
  readonly sections: readonly SelectRow<typeof publicDiscussionSections>[]
  readonly consultations: readonly SelectRow<
    typeof publicDiscussionConsultations
  >[]
  readonly consultationLifecycleIntents: readonly SelectRow<
    typeof publicDiscussionConsultationLifecycleIntents
  >[]
  readonly consultationActs: readonly SelectRow<
    typeof publicDiscussionConsultationActs
  >[]
  readonly comments: readonly SelectRow<typeof publicDiscussionComments>[]
  readonly actReactions: readonly SelectRow<
    typeof publicDiscussionActReactions
  >[]
  readonly sectionReactions: readonly SelectRow<
    typeof publicDiscussionSectionReactions
  >[]
  readonly commentReactions: readonly SelectRow<
    typeof publicDiscussionCommentReactions
  >[]
}

const assertRowsMatch = (
  table: string,
  actual: readonly Readonly<Record<string, unknown>>[],
  expected: readonly Readonly<Record<string, unknown>>[],
): void => assertCanonicalRows('Public Discussions', table, actual, expected)

export const assertPublicDiscussionsSeed = (input: {
  readonly fixture: PublicDiscussionsTestFixture
  readonly rows: PublicDiscussionsSeedRows
}): void => {
  const { fixture, rows } = input
  const timestamp = fixture.settings.createdAt

  assertRowsMatch('settings', rows.settings, [
    {
      key: 'default',
      about: fixture.settings.about,
      aboutHtml: fixture.settings.aboutHtml,
      sourceHtmlSha256: null,
      revision: fixture.settings.revision,
      createdAt: fixture.settings.createdAt,
      updatedAt: fixture.settings.updatedAt,
    },
  ])
  assertRowsMatch('categories', rows.categories, fixture.categories)
  assertRowsMatch('types', rows.types, fixture.types)
  assertRowsMatch('tags', rows.tags, fixture.tags)
  assertRowsMatch(
    'acts',
    rows.acts,
    fixture.acts.map((act) => ({
      id: act.id,
      legacyId: act.legacyId,
      title: act.title,
      lifecycle: act.lifecycle,
      visibility: act.visibility,
      intro: act.intro,
      introHtml: act.introHtml,
      sourceHtmlSha256: null,
      categoryId: act.categoryId,
      typeId: act.typeId,
      authorKind: act.author.kind,
      authorCommunityUnitId:
        act.author.kind === 'community-structure-unit' ? act.author.id : null,
      authorEnterpriseId:
        act.author.kind === 'enterprise' ? act.author.id : null,
      initiatorKind: act.initiator.kind,
      initiatorCommunityUnitId:
        act.initiator.kind === 'community-structure-unit'
          ? act.initiator.id
          : null,
      initiatorEnterpriseId:
        act.initiator.kind === 'enterprise' ? act.initiator.id : null,
      opensAt: act.opensAt,
      closesAt: act.closesAt,
      revision: act.revision,
      createdAt: act.createdAt,
      updatedAt: act.updatedAt,
      archivedAt: act.archivedAt,
      closedAt: act.closedAt,
      closeReason: act.closeReason,
    })),
  )
  assertRowsMatch(
    'act lifecycle intents',
    rows.actLifecycleIntents,
    fixture.acts.flatMap((act) =>
      act.lifecycle === 'scheduled' || act.lifecycle === 'open'
        ? [
            {
              actId: act.id,
              boundary: 'open',
              dueAt: act.opensAt,
              processedAt: null,
              revision: 0,
              createdAt: act.updatedAt,
              updatedAt: act.updatedAt,
            },
            {
              actId: act.id,
              boundary: 'close',
              dueAt: act.closesAt,
              processedAt: null,
              revision: 0,
              createdAt: act.updatedAt,
              updatedAt: act.updatedAt,
            },
          ]
        : [],
    ),
  )
  assertRowsMatch(
    'act tags',
    rows.actTags,
    fixture.acts.flatMap((act) =>
      act.tagIds.map((tagId) => ({ actId: act.id, tagId })),
    ),
  )
  assertRowsMatch(
    'act documents',
    rows.actDocuments,
    fixture.acts.flatMap((act) =>
      act.relatedDocumentIds.map((documentId, position) => ({
        actId: act.id,
        documentId,
        position,
      })),
    ),
  )
  assertRowsMatch(
    'sections',
    rows.sections,
    fixture.acts.flatMap((act) =>
      act.sections.map((section) => ({
        id: section.id,
        actId: act.id,
        anchorKey: section.anchorKey,
        title: section.title,
        content: section.content,
        contentHtml: section.contentHtml,
        sourceHtmlSha256: null,
        position: section.position,
      })),
    ),
  )
  assertRowsMatch(
    'consultations',
    rows.consultations,
    fixture.consultations.map((consultation) => ({
      id: consultation.id,
      legacyId: consultation.legacyId,
      title: consultation.title,
      description: consultation.description,
      descriptionHtml: consultation.descriptionHtml,
      sourceHtmlSha256: null,
      startsAt: consultation.startsAt,
      visibility: consultation.visibility,
      initiatorKind: consultation.initiator?.kind ?? null,
      initiatorCommunityUnitId:
        consultation.initiator?.kind === 'community-structure-unit'
          ? consultation.initiator.id
          : null,
      initiatorEnterpriseId:
        consultation.initiator?.kind === 'enterprise'
          ? consultation.initiator.id
          : null,
      address: consultation.address,
      addressNote: consultation.addressNote,
      revision: consultation.revision,
      createdAt: consultation.createdAt,
      updatedAt: consultation.updatedAt,
      archivedAt: consultation.archivedAt,
    })),
  )
  assertRowsMatch(
    'consultation lifecycle intents',
    rows.consultationLifecycleIntents,
    fixture.consultations
      .filter((consultation) => consultation.archivedAt === null)
      .map((consultation) => ({
        consultationId: consultation.id,
        dueAt: consultation.startsAt,
        processedAt: null,
        revision: 0,
        createdAt: consultation.updatedAt,
        updatedAt: consultation.updatedAt,
      })),
  )
  assertRowsMatch(
    'consultation acts',
    rows.consultationActs,
    fixture.consultations.flatMap((consultation) =>
      consultation.actIds.map((actId, position) => ({
        consultationId: consultation.id,
        actId,
        position,
      })),
    ),
  )
  assertRowsMatch(
    'comments',
    rows.comments,
    fixture.comments.map((comment) => ({
      id: comment.id,
      actId: comment.target.kind === 'act' ? comment.target.id : null,
      sectionId: comment.target.kind === 'section' ? comment.target.id : null,
      parentId: comment.parentId,
      actorId: comment.actor.id,
      actorDisplayName: comment.actor.displayName,
      message: comment.message,
      moderation: comment.moderation,
      createdAt: comment.createdAt,
      updatedAt: comment.updatedAt,
    })),
  )
  assertRowsMatch(
    'act reactions',
    rows.actReactions,
    fixture.reactions.flatMap((reaction) =>
      reaction.target.kind === 'act'
        ? [
            {
              actId: reaction.target.id,
              actorId: reaction.actorId,
              reaction: reaction.reaction,
              createdAt: timestamp,
              updatedAt: timestamp,
            },
          ]
        : [],
    ),
  )
  assertRowsMatch(
    'section reactions',
    rows.sectionReactions,
    fixture.reactions.flatMap((reaction) =>
      reaction.target.kind === 'section'
        ? [
            {
              sectionId: reaction.target.id,
              actorId: reaction.actorId,
              reaction: reaction.reaction,
              createdAt: timestamp,
              updatedAt: timestamp,
            },
          ]
        : [],
    ),
  )
  assertRowsMatch(
    'comment reactions',
    rows.commentReactions,
    fixture.reactions.flatMap((reaction) =>
      reaction.target.kind === 'comment'
        ? [
            {
              commentId: reaction.target.id,
              actorId: reaction.actorId,
              reaction: reaction.reaction,
              createdAt: timestamp,
              updatedAt: timestamp,
            },
          ]
        : [],
    ),
  )
}
