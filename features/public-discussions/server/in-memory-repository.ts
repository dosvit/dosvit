import { randomUUID } from 'node:crypto'

import { communityStructurePublicUnitPath } from '@dosvit/community-structure/definition'
import type {
  PublicDiscussionActAdminDetail,
  PublicDiscussionActCard,
  PublicDiscussionActDetail,
  PublicDiscussionComment,
  PublicDiscussionCommentReply,
  PublicDiscussionCommentTarget,
  PublicDiscussionConsultationAdminDetail,
  PublicDiscussionConsultationCard,
  PublicDiscussionConsultationDetail,
  PublicDiscussionModerationList,
  PublicDiscussionModerationListInput,
  PublicDiscussionReaction,
  PublicDiscussionReactionResult,
  PublicDiscussionReactionTarget,
  PublicDiscussionReference,
  PublicDiscussionSection,
} from '@dosvit/contracts/public-discussions'
import { emptyPublicDiscussionDocument } from '@dosvit/contracts/public-discussions'
import {
  collectManagedImageObjectIds,
  sanitizeManagedRichText,
} from '@dosvit/rich-text'

import type {
  InMemoryPublicDiscussionsRepository,
  PreparedPublicDiscussionActWrite,
  PreparedPublicDiscussionConsultationWrite,
  PreparedPublicDiscussionSettingsWrite,
  PublicDiscussionActMutationResult,
  PublicDiscussionActRecord,
  PublicDiscussionAuditEvent,
  PublicDiscussionAuditWriter,
  PublicDiscussionCommentMutationResult,
  PublicDiscussionCommentRecord,
  PublicDiscussionConsultationMutationResult,
  PublicDiscussionConsultationRecord,
  PublicDiscussionDictionary,
  PublicDiscussionDictionaryKind,
  PublicDiscussionDictionaryMutationResult,
  PublicDiscussionMutation,
  PublicDiscussionMutationFailure,
  PublicDiscussionReactionMutationResult,
  PublicDiscussionReactionRecord,
  PublicDiscussionSectionRecord,
  PublicDiscussionSettingsMutationResult,
  PublicDiscussionsRepositorySeed,
} from './repository'
import { derivePublicDiscussionLifecycle } from './repository'

type RepositoryOptions = {
  readonly appendAuditEvent?: PublicDiscussionAuditWriter['append']
  readonly generateId?: () => string
}

type AuditDetails = Partial<PublicDiscussionAuditEvent['details']>

const ukrainianCollator = new Intl.Collator('uk-UA', {
  sensitivity: 'base',
  numeric: true,
})

const clone = <Value>(value: Value): Value => structuredClone(value)

const targetKey = (
  target: PublicDiscussionReactionTarget | PublicDiscussionCommentTarget,
): string => `${target.kind}:${target.id}`

const reactionKey = (
  target: PublicDiscussionReactionTarget,
  actorId: string,
): string => `${targetKey(target)}:${actorId}`

const sameTarget = (
  left: PublicDiscussionCommentTarget,
  right: PublicDiscussionCommentTarget,
): boolean => left.kind === right.kind && left.id === right.id

const compareDictionaries = (
  left: PublicDiscussionDictionary,
  right: PublicDiscussionDictionary,
): number =>
  ukrainianCollator.compare(left.name, right.name) ||
  left.id.localeCompare(right.id)

const normalizeSearch = (value: string): string =>
  value.trim().toLocaleLowerCase('uk-UA')

const stripHtml = (value: string): string => value.replaceAll(/<[^>]*>/g, ' ')

const page = <Value>(
  values: readonly Value[],
  pageNumber: number,
  pageSize: number,
): readonly Value[] => {
  const offset = (pageNumber - 1) * pageSize
  return values.slice(offset, offset + pageSize)
}

const failure = (
  kind: PublicDiscussionMutationFailure['kind'],
): PublicDiscussionMutationFailure => ({ kind })

/**
 * A transaction-shaped, single-municipality aggregate used by unit tests and
 * local composition. Writes are serialized so concurrent reaction calls see
 * the latest unique actor/target row before calculating their result.
 */
export const createInMemoryPublicDiscussionsRepository = (
  seed: PublicDiscussionsRepositorySeed,
  options: RepositoryOptions = {},
): InMemoryPublicDiscussionsRepository => {
  let settings = clone(
    seed.settings ?? {
      about: emptyPublicDiscussionDocument,
      aboutHtml: '<p></p>',
      revision: 0,
      createdAt: '1970-01-01T00:00:00.000Z',
      updatedAt: '1970-01-01T00:00:00.000Z',
    },
  )
  const categories = new Map<string, PublicDiscussionDictionary>(
    (seed.categories ?? []).map((value) => [value.id, clone(value)]),
  )
  const types = new Map<string, PublicDiscussionDictionary>(
    (seed.types ?? []).map((value) => [value.id, clone(value)]),
  )
  const tags = new Map<string, PublicDiscussionDictionary>(
    (seed.tags ?? []).map((value) => [value.id, clone(value)]),
  )
  const acts = new Map(
    (seed.acts ?? []).map((value) => [value.id, clone(value)]),
  )
  const actsByLegacyId = new Map<string, PublicDiscussionActRecord>()
  for (const act of acts.values()) {
    if (!act.legacyId) continue
    if (
      actsByLegacyId.has(act.legacyId) ||
      (acts.has(act.legacyId) && act.legacyId !== act.id)
    ) {
      throw new Error(
        `Ambiguous Public Discussions act legacy ID ${act.legacyId}.`,
      )
    }
    actsByLegacyId.set(act.legacyId, act)
  }
  const consultations = new Map(
    (seed.consultations ?? []).map((value) => [value.id, clone(value)]),
  )
  const consultationsByLegacyId = new Map<
    string,
    PublicDiscussionConsultationRecord
  >()
  for (const consultation of consultations.values()) {
    if (!consultation.legacyId) continue
    if (
      consultationsByLegacyId.has(consultation.legacyId) ||
      (consultations.has(consultation.legacyId) &&
        consultation.legacyId !== consultation.id)
    ) {
      throw new Error(
        `Ambiguous Public Discussions consultation legacy ID ${consultation.legacyId}.`,
      )
    }
    consultationsByLegacyId.set(consultation.legacyId, consultation)
  }
  const comments = new Map(
    (seed.comments ?? []).map((value) => [value.id, clone(value)]),
  )
  const communityStructureUnits = new Map(
    (seed.communityStructureUnits ?? []).map((value) => [
      value.id,
      clone(value),
    ]),
  )
  const enterprises = new Map(
    (seed.enterprises ?? []).map((value) => [value.id, clone(value)]),
  )
  const documents = new Map(
    (seed.documents ?? []).map((value) => [value.id, clone(value)]),
  )
  const storedObjects = new Map(
    (seed.storedObjects ?? []).map((value) => [value.id, clone(value)]),
  )
  const reactions = new Map<string, PublicDiscussionReactionRecord>()
  const auditEvents: PublicDiscussionAuditEvent[] = []
  let writeTail: Promise<void> = Promise.resolve()

  for (const reaction of seed.reactions ?? []) {
    const key = reactionKey(reaction.target, reaction.actorId)
    if (reactions.has(key)) {
      throw new Error(`Duplicate Public Discussions reaction ${key}.`)
    }
    reactions.set(key, clone(reaction))
  }

  const dictionaryMap = (
    kind: PublicDiscussionDictionaryKind,
  ): Map<string, PublicDiscussionDictionary> => {
    switch (kind) {
      case 'category':
        return categories
      case 'type':
        return types
      case 'tag':
        return tags
    }
  }

  const serializeWrite = <Value>(
    operation: () => Promise<Value>,
  ): Promise<Value> => {
    const result = writeTail.then(operation, operation)
    writeTail = result.then(
      () => undefined,
      () => undefined,
    )
    return result
  }

  const createAudit = (
    action: PublicDiscussionAuditEvent['action'],
    target: PublicDiscussionAuditEvent['target'],
    mutation: PublicDiscussionMutation,
    details: AuditDetails = {},
  ): PublicDiscussionAuditEvent => ({
    actor: { kind: 'authenticated', ...mutation.actor },
    requestId: mutation.requestId,
    featureKey: 'public-discussions',
    action,
    target,
    details: {
      previousRevision: details.previousRevision ?? null,
      revision: details.revision ?? null,
      lifecycle: details.lifecycle ?? null,
      visibility: details.visibility ?? null,
      parentId: details.parentId ?? null,
      reaction: details.reaction ?? 'none',
      previousReaction: details.previousReaction ?? 'none',
      reason: details.reason ?? null,
    },
    occurredAt: mutation.occurredAt,
  })

  const recordAudit = async (
    event: PublicDiscussionAuditEvent,
  ): Promise<void> => {
    await options.appendAuditEvent?.(clone(event))
    auditEvents.push(clone(event))
  }

  const nextId = (reservedIds: ReadonlySet<string> = new Set()): string => {
    const generateId = options.generateId ?? randomUUID
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const id = generateId()
      const sectionExists = [...acts.values()].some((act) =>
        act.sections.some((section) => section.id === id),
      )
      if (
        !acts.has(id) &&
        !consultations.has(id) &&
        !comments.has(id) &&
        !sectionExists &&
        !reservedIds.has(id)
      ) {
        return id
      }
    }
    throw new Error('The Public Discussions ID source returned collisions.')
  }

  const requiredDictionary = (
    values: Map<string, PublicDiscussionDictionary>,
    id: string,
  ): PublicDiscussionDictionary => {
    const value = values.get(id)
    if (!value) {
      throw new Error(`Public Discussions dictionary ${id} is missing.`)
    }
    return value
  }

  const resolveReference = (
    reference: PublicDiscussionActRecord['author'],
  ): PublicDiscussionReference => {
    if (reference.kind === 'community-structure-unit') {
      const unit = communityStructureUnits.get(reference.id)
      if (!unit) {
        throw new Error(
          `Community Structure reference ${reference.id} is missing.`,
        )
      }
      return {
        kind: 'community-structure-unit',
        unit: clone(unit),
        publicPath: communityStructurePublicUnitPath(unit.slug),
      }
    }
    const enterprise = enterprises.get(reference.id)
    if (!enterprise) {
      throw new Error(`Enterprise reference ${reference.id} is missing.`)
    }
    return { kind: 'enterprise', enterprise: clone(enterprise) }
  }

  const reactionFor = (
    target: PublicDiscussionReactionTarget,
    actorId: string | null,
  ): PublicDiscussionReaction => {
    if (!actorId) {
      return 'none'
    }
    return reactions.get(reactionKey(target, actorId))?.reaction ?? 'none'
  }

  const reactionCounts = (
    target: PublicDiscussionReactionTarget,
  ): { readonly likesCount: number; readonly dislikesCount: number } => {
    let likesCount = 0
    let dislikesCount = 0
    for (const record of reactions.values()) {
      if (targetKey(record.target) !== targetKey(target)) {
        continue
      }
      if (record.reaction === 'like') {
        likesCount += 1
      } else {
        dislikesCount += 1
      }
    }
    return { likesCount, dislikesCount }
  }

  const visibleCommentCount = (target: PublicDiscussionCommentTarget): number =>
    [...comments.values()].filter(
      (comment) =>
        sameTarget(comment.target, target) && comment.moderation === 'visible',
    ).length

  const actLifecycle = (act: PublicDiscussionActRecord, now: Date) =>
    derivePublicDiscussionLifecycle(
      act.lifecycle,
      act.opensAt,
      act.closesAt,
      now,
    )

  const hasActiveDictionaries = (act: PublicDiscussionActRecord): boolean =>
    requiredDictionary(categories, act.categoryId).isActive &&
    requiredDictionary(types, act.typeId).isActive &&
    act.tagIds.every((id) => requiredDictionary(tags, id).isActive)

  const isPublicAct = (act: PublicDiscussionActRecord, now: Date): boolean => {
    const lifecycle = actLifecycle(act, now)
    return (
      act.visibility === 'public' &&
      (lifecycle === 'open' || lifecycle === 'closed') &&
      hasActiveDictionaries(act)
    )
  }

  const toActCard = (
    act: PublicDiscussionActRecord,
    now: Date,
  ): PublicDiscussionActCard => {
    const actTarget = { kind: 'act' as const, id: act.id }
    return {
      id: act.id,
      legacyId: act.legacyId,
      title: act.title,
      lifecycle: actLifecycle(act, now),
      visibility: act.visibility,
      category: clone(requiredDictionary(categories, act.categoryId)),
      type: clone(requiredDictionary(types, act.typeId)),
      tags: act.tagIds.map((id) => clone(requiredDictionary(tags, id))),
      opensAt: act.opensAt,
      closesAt: act.closesAt,
      commentsCount: visibleCommentCount(actTarget),
      ...reactionCounts(actTarget),
      publicPath: `/public-discussions/show/${act.id}`,
    }
  }

  const toSection = (
    section: PublicDiscussionSectionRecord,
    actorId: string | null,
  ): PublicDiscussionSection => {
    const target = { kind: 'section' as const, id: section.id }
    return {
      id: section.id,
      anchorKey: section.anchorKey,
      title: section.title,
      contentHtml: section.contentHtml,
      position: section.position,
      commentsCount: visibleCommentCount(target),
      ...reactionCounts(target),
      reaction: reactionFor(target, actorId),
    }
  }

  const isPublicConsultation = (
    consultation: PublicDiscussionConsultationRecord,
  ): boolean =>
    consultation.visibility === 'public' && consultation.archivedAt === null

  const toConsultationCard = (
    consultation: PublicDiscussionConsultationRecord,
    now: Date,
  ): PublicDiscussionConsultationCard => ({
    id: consultation.id,
    legacyId: consultation.legacyId,
    title: consultation.title,
    startsAt: consultation.startsAt,
    timing:
      Date.parse(consultation.startsAt) > now.getTime() ? 'upcoming' : 'past',
    visibility: consultation.visibility,
    addressLabel: consultation.address.displayLabel,
    publicPath: `/public-discussions/consultation/${consultation.id}`,
  })

  const toActDetail = (
    act: PublicDiscussionActRecord,
    now: Date,
    actorId: string | null,
    publicRelationsOnly: boolean,
  ): PublicDiscussionActDetail => {
    const target = { kind: 'act' as const, id: act.id }
    return {
      ...toActCard(act, now),
      introHtml: act.introHtml,
      author: resolveReference(act.author),
      initiator: resolveReference(act.initiator),
      sections: [...act.sections]
        .sort(
          (left, right) =>
            left.position - right.position || left.id.localeCompare(right.id),
        )
        .map((section) => toSection(section, actorId)),
      relatedDocuments: act.relatedDocumentIds.map((id) => {
        const document = documents.get(id)
        if (!document) {
          throw new Error(`Document reference ${id} is missing.`)
        }
        return clone(document)
      }),
      reaction: reactionFor(target, actorId),
      consultations: [...consultations.values()]
        .filter(
          (consultation) =>
            consultation.actIds.includes(act.id) &&
            (!publicRelationsOnly || isPublicConsultation(consultation)),
        )
        .sort(
          (left, right) =>
            left.startsAt.localeCompare(right.startsAt) ||
            left.id.localeCompare(right.id),
        )
        .slice(0, 100)
        .map((consultation) => ({
          id: consultation.id,
          title: consultation.title,
          startsAt: consultation.startsAt,
          publicPath: `/public-discussions/consultation/${consultation.id}`,
        })),
    }
  }

  const toAdminAct = (
    act: PublicDiscussionActRecord,
    now: Date,
    actorId: string | null,
  ): PublicDiscussionActAdminDetail => ({
    ...toActDetail(act, now, actorId, false),
    intro: clone(act.intro),
    sections: [...act.sections]
      .sort(
        (left, right) =>
          left.position - right.position || left.id.localeCompare(right.id),
      )
      .map((section) => ({
        ...toSection(section, actorId),
        content: clone(section.content),
      })),
    revision: act.revision,
    createdAt: act.createdAt,
    updatedAt: act.updatedAt,
    archivedAt: act.archivedAt,
  })

  const toConsultationDetail = (
    consultation: PublicDiscussionConsultationRecord,
    now: Date,
    publicRelationsOnly: boolean,
  ): PublicDiscussionConsultationDetail => ({
    ...toConsultationCard(consultation, now),
    descriptionHtml: consultation.descriptionHtml,
    initiator: consultation.initiator
      ? resolveReference(consultation.initiator)
      : null,
    address: clone(consultation.address),
    addressNote: consultation.addressNote,
    acts: consultation.actIds.flatMap((id) => {
      const act = acts.get(id)
      if (!act || (publicRelationsOnly && !isPublicAct(act, now))) {
        return []
      }
      return [toActCard(act, now)]
    }),
  })

  const toAdminConsultation = (
    consultation: PublicDiscussionConsultationRecord,
    now: Date,
  ): PublicDiscussionConsultationAdminDetail => ({
    ...toConsultationDetail(consultation, now, false),
    description: clone(consultation.description),
    revision: consultation.revision,
    createdAt: consultation.createdAt,
    updatedAt: consultation.updatedAt,
    archivedAt: consultation.archivedAt,
  })

  const toCommentReply = (
    comment: PublicDiscussionCommentRecord,
    actorId: string | null,
    includeHiddenText: boolean,
  ): PublicDiscussionCommentReply => {
    const target = { kind: 'comment' as const, id: comment.id }
    return {
      id: comment.id,
      target: clone(comment.target),
      parentId: comment.parentId,
      actor: clone(comment.actor),
      message:
        includeHiddenText || comment.moderation === 'visible'
          ? comment.message
          : '',
      moderation: comment.moderation,
      ...reactionCounts(target),
      reaction: reactionFor(target, actorId),
      createdAt: comment.createdAt,
      updatedAt: comment.updatedAt,
    }
  }

  const toComment = (
    comment: PublicDiscussionCommentRecord,
    actorId: string | null,
    includeHiddenText: boolean,
  ): PublicDiscussionComment => ({
    ...toCommentReply(comment, actorId, includeHiddenText),
    replies: [...comments.values()]
      .filter(
        (candidate) =>
          candidate.parentId === comment.id &&
          sameTarget(candidate.target, comment.target),
      )
      .sort(
        (left, right) =>
          left.createdAt.localeCompare(right.createdAt) ||
          left.id.localeCompare(right.id),
      )
      .slice(0, 500)
      .map((reply) => toCommentReply(reply, actorId, includeHiddenText)),
  })

  const actForCommentTarget = (
    target: PublicDiscussionCommentTarget,
  ): PublicDiscussionActRecord | null => {
    if (target.kind === 'act') {
      return acts.get(target.id) ?? null
    }
    return (
      [...acts.values()].find((act) =>
        act.sections.some((section) => section.id === target.id),
      ) ?? null
    )
  }

  const commentTargetLabel = (
    target: PublicDiscussionCommentTarget,
  ): string => {
    const act = actForCommentTarget(target)
    if (!act) {
      throw new Error(
        `Public Discussions comment target ${target.kind}:${target.id} is missing.`,
      )
    }
    if (target.kind === 'act') return act.title
    const section = act.sections.find((candidate) => candidate.id === target.id)
    if (!section) {
      throw new Error(
        `Public Discussions comment section ${target.id} is missing.`,
      )
    }
    return `${act.title} · ${section.title ?? section.anchorKey}`
  }

  const actForReactionTarget = (
    target: PublicDiscussionReactionTarget,
  ): PublicDiscussionActRecord | null => {
    if (target.kind !== 'comment') {
      return actForCommentTarget(target)
    }
    const comment = comments.get(target.id)
    return comment ? actForCommentTarget(comment.target) : null
  }

  const isPublicCommentTarget = (
    target: PublicDiscussionCommentTarget,
    now: Date,
  ): boolean => {
    const act = actForCommentTarget(target)
    return Boolean(act && isPublicAct(act, now))
  }

  const isOpenReactionTarget = (
    target: PublicDiscussionReactionTarget,
    now: Date,
  ): boolean => {
    const act = actForReactionTarget(target)
    if (!act || !isPublicAct(act, now) || actLifecycle(act, now) !== 'open') {
      return false
    }
    if (target.kind !== 'comment') {
      return true
    }
    return comments.get(target.id)?.moderation === 'visible'
  }

  const reactionResult = (
    target: PublicDiscussionReactionTarget,
    actorId: string,
  ): PublicDiscussionReactionResult => ({
    target: clone(target),
    reaction: reactionFor(target, actorId),
    ...reactionCounts(target),
  })

  const validateReference = (
    reference: PublicDiscussionActRecord['author'],
  ): 'reference-not-found' | 'inactive-reference' | null => {
    if (reference.kind === 'community-structure-unit') {
      return communityStructureUnits.has(reference.id)
        ? null
        : 'reference-not-found'
    }
    const enterprise = enterprises.get(reference.id)
    if (!enterprise) {
      return 'reference-not-found'
    }
    return enterprise.status === 'active' ? null : 'inactive-reference'
  }

  const resolveContent = (
    document: PreparedPublicDiscussionSettingsWrite['about'],
  ):
    | ReturnType<typeof sanitizeManagedRichText>
    | PublicDiscussionMutationFailure => {
    const objectIds = collectManagedImageObjectIds(document)
    const invalidObject = objectIds.some((objectId) => {
      const object = storedObjects.get(objectId)
      return (
        !object ||
        object.municipalityId !== seed.municipalityId ||
        object.ownerFeature !== 'public-discussions' ||
        object.state !== 'ready' ||
        !object.mediaType.startsWith('image/') ||
        object.imageUrl === null
      )
    })
    if (invalidObject) {
      return failure('object-not-ready')
    }

    try {
      return sanitizeManagedRichText(document, {
        resolveManagedImageUrl: (objectId) =>
          storedObjects.get(objectId)?.imageUrl ?? null,
      })
    } catch {
      return failure('object-not-ready')
    }
  }

  const validateActReferences = (
    input: PreparedPublicDiscussionActWrite,
  ): 'reference-not-found' | 'inactive-reference' | null => {
    const category = categories.get(input.categoryId)
    const type = types.get(input.typeId)
    const selectedTags = input.tagIds.map((id) => tags.get(id))
    if (
      !category ||
      !type ||
      selectedTags.some((value) => !value) ||
      input.relatedDocumentIds.some((id) => !documents.has(id))
    ) {
      return 'reference-not-found'
    }
    if (
      !category.isActive ||
      !type.isActive ||
      selectedTags.some((value) => !value?.isActive)
    ) {
      return 'inactive-reference'
    }
    return validateReference(input.author) ?? validateReference(input.initiator)
  }

  const validateStoredActReferences = (
    act: PublicDiscussionActRecord,
  ): 'reference-not-found' | 'inactive-reference' | null =>
    validateActReferences({
      title: act.title,
      intro: act.intro,
      categoryId: act.categoryId,
      typeId: act.typeId,
      tagIds: [...act.tagIds],
      author: act.author,
      initiator: act.initiator,
      opensAt: act.opensAt,
      closesAt: act.closesAt,
      sections: act.sections,
      relatedDocumentIds: [...act.relatedDocumentIds],
    })

  const validateConsultationReferences = (
    input: PreparedPublicDiscussionConsultationWrite,
  ): 'reference-not-found' | 'inactive-reference' | null => {
    if (input.actIds.some((id) => !acts.has(id))) {
      return 'reference-not-found'
    }
    return input.initiator ? validateReference(input.initiator) : null
  }

  const sectionIsInUse = (sectionId: string): boolean =>
    [...comments.values()].some(
      (comment) =>
        comment.target.kind === 'section' && comment.target.id === sectionId,
    ) ||
    [...reactions.values()].some(
      (reaction) =>
        reaction.target.kind === 'section' && reaction.target.id === sectionId,
    )

  const buildSections = (
    input: PreparedPublicDiscussionActWrite['sections'],
    previous: PublicDiscussionActRecord | null,
  ):
    | {
        readonly kind: 'saved'
        readonly sections: PublicDiscussionSectionRecord[]
      }
    | PublicDiscussionMutationFailure => {
    const previousById = new Map(
      (previous?.sections ?? []).map((section) => [section.id, section]),
    )
    const previousByAnchor = new Map(
      (previous?.sections ?? []).map((section) => [section.anchorKey, section]),
    )
    const submittedIds = new Set(
      input.flatMap((section) => {
        const retainedId =
          section.id ?? previousByAnchor.get(section.anchorKey)?.id
        return retainedId ? [retainedId] : []
      }),
    )
    if (
      previous?.sections.some(
        (section) =>
          !submittedIds.has(section.id) && sectionIsInUse(section.id),
      )
    ) {
      return failure('in-use')
    }

    const sections: PublicDiscussionSectionRecord[] = []
    const assignedIds = new Set<string>()
    for (const section of input) {
      if (section.id && previous && !previousById.has(section.id)) {
        return failure('nested-id-conflict')
      }
      if (
        section.id &&
        !previous &&
        [...acts.values()].some((act) =>
          act.sections.some((value) => value.id === section.id),
        )
      ) {
        return failure('nested-id-conflict')
      }
      const retainedId =
        section.id ?? previousByAnchor.get(section.anchorKey)?.id
      const resolvedId = retainedId ?? nextId(assignedIds)
      if (assignedIds.has(resolvedId)) {
        return failure('nested-id-conflict')
      }
      assignedIds.add(resolvedId)
      const content = resolveContent(section.content)
      if ('kind' in content) {
        return content
      }
      sections.push({
        id: resolvedId,
        anchorKey: section.anchorKey,
        title: section.title,
        content: clone(content.document),
        contentHtml: content.html,
        position: section.position,
      })
    }
    return { kind: 'saved', sections }
  }

  const dictionaryInUse = (
    kind: PublicDiscussionDictionaryKind,
    id: string,
  ): boolean =>
    [...acts.values()].some((act) => {
      switch (kind) {
        case 'category':
          return act.categoryId === id
        case 'type':
          return act.typeId === id
        case 'tag':
          return act.tagIds.includes(id)
      }
      return false
    })

  const saveAct = async (
    previous: PublicDiscussionActRecord | null,
    next: PublicDiscussionActRecord,
    action: PublicDiscussionAuditEvent['action'],
    mutation: PublicDiscussionMutation,
    now: Date,
    reason: string | null = null,
  ): Promise<PublicDiscussionActMutationResult> => {
    await recordAudit(
      createAudit(action, { type: 'act', id: next.id }, mutation, {
        previousRevision: previous?.revision ?? null,
        revision: next.revision,
        lifecycle: actLifecycle(next, now),
        visibility: next.visibility,
        reason,
      }),
    )
    acts.set(next.id, clone(next))
    return {
      kind: 'saved',
      act: toAdminAct(next, now, mutation.actor.id),
    }
  }

  const changeAct = (
    id: string,
    expectedRevision: number,
    mutation: PublicDiscussionMutation,
    now: Date,
    change: (current: PublicDiscussionActRecord) =>
      | {
          readonly next: PublicDiscussionActRecord
          readonly action: PublicDiscussionAuditEvent['action']
          readonly reason?: string | null
        }
      | PublicDiscussionMutationFailure,
  ): Promise<PublicDiscussionActMutationResult> =>
    serializeWrite(async () => {
      const current = acts.get(id)
      if (!current) {
        return failure('not-found')
      }
      if (current.revision !== expectedRevision) {
        return failure('revision-conflict')
      }
      const result = change(current)
      if ('kind' in result) {
        return result
      }
      return saveAct(
        current,
        result.next,
        result.action,
        mutation,
        now,
        result.reason,
      )
    })

  return {
    async overview(now) {
      const publicActs = [...acts.values()].filter((act) =>
        isPublicAct(act, now),
      )
      const publicActIds = new Set(publicActs.map((act) => act.id))
      const publicComments = [...comments.values()].filter((comment) => {
        const act = actForCommentTarget(comment.target)
        return Boolean(act && publicActIds.has(act.id))
      })
      const participantIds = new Set(
        publicComments.map((comment) => comment.actor.id),
      )
      for (const reaction of reactions.values()) {
        const act = actForReactionTarget(reaction.target)
        if (act && publicActIds.has(act.id)) {
          participantIds.add(reaction.actorId)
        }
      }
      return {
        aboutHtml: settings.aboutHtml,
        statistics: {
          publicActs: publicActs.length,
          openActs: publicActs.filter(
            (act) => actLifecycle(act, now) === 'open',
          ).length,
          participants: participantIds.size,
          visibleComments: publicComments.filter(
            (comment) => comment.moderation === 'visible',
          ).length,
        },
        latestActs: publicActs
          .sort(
            (left, right) =>
              right.opensAt.localeCompare(left.opensAt) ||
              left.id.localeCompare(right.id),
          )
          .slice(0, 12)
          .map((act) => toActCard(act, now)),
        upcomingConsultations: [...consultations.values()]
          .filter(
            (consultation) =>
              isPublicConsultation(consultation) &&
              Date.parse(consultation.startsAt) > now.getTime(),
          )
          .sort(
            (left, right) =>
              left.startsAt.localeCompare(right.startsAt) ||
              left.id.localeCompare(right.id),
          )
          .slice(0, 24)
          .map((consultation) => toConsultationCard(consultation, now)),
      }
    },

    async listPublicActs(query, now) {
      const search = normalizeSearch(query.query)
      const filtered = [...acts.values()]
        .filter((act) => isPublicAct(act, now))
        .filter((act) => {
          const lifecycle = actLifecycle(act, now)
          const haystack = [act.title, act.introHtml]
            .join(' ')
            .toLocaleLowerCase('uk-UA')
          return (
            (!search || stripHtml(haystack).includes(search)) &&
            (query.lifecycle.length === 0 ||
              query.lifecycle.includes(lifecycle as 'open' | 'closed')) &&
            (query.typeIds.length === 0 ||
              query.typeIds.includes(act.typeId)) &&
            (query.tagIds.length === 0 ||
              act.tagIds.some((id) => query.tagIds.includes(id))) &&
            (!query.openedFrom ||
              Date.parse(act.opensAt) >= Date.parse(query.openedFrom)) &&
            (!query.openedTo ||
              Date.parse(act.opensAt) <= Date.parse(query.openedTo))
          )
        })
        .sort(
          (left, right) =>
            right.opensAt.localeCompare(left.opensAt) ||
            left.id.localeCompare(right.id),
        )
      return {
        items: page(filtered, query.page, query.pageSize).map((act) =>
          toActCard(act, now),
        ),
        page: query.page,
        pageSize: query.pageSize,
        total: filtered.length,
      }
    },

    async findPublicAct(identifier, now, actorId) {
      const act = acts.get(identifier) ?? actsByLegacyId.get(identifier)
      return act && isPublicAct(act, now)
        ? toActDetail(act, now, actorId, true)
        : null
    },

    async listPublicConsultations(query, now) {
      const search = normalizeSearch(query.query)
      const filtered = [...consultations.values()]
        .filter(isPublicConsultation)
        .filter((consultation) => {
          const timing =
            Date.parse(consultation.startsAt) > now.getTime()
              ? 'upcoming'
              : 'past'
          return (
            (!search ||
              `${consultation.title} ${consultation.address.displayLabel}`
                .toLocaleLowerCase('uk-UA')
                .includes(search)) &&
            (query.timing === 'all' || query.timing === timing) &&
            (!query.startsFrom ||
              Date.parse(consultation.startsAt) >=
                Date.parse(query.startsFrom)) &&
            (!query.startsTo ||
              Date.parse(consultation.startsAt) <= Date.parse(query.startsTo))
          )
        })
        .sort(
          (left, right) =>
            left.startsAt.localeCompare(right.startsAt) ||
            left.id.localeCompare(right.id),
        )
      return {
        items: page(filtered, query.page, query.pageSize).map((consultation) =>
          toConsultationCard(consultation, now),
        ),
        page: query.page,
        pageSize: query.pageSize,
        total: filtered.length,
      }
    },

    async findPublicConsultation(identifier, now) {
      const consultation =
        consultations.get(identifier) ?? consultationsByLegacyId.get(identifier)
      return consultation && isPublicConsultation(consultation)
        ? toConsultationDetail(consultation, now, true)
        : null
    },

    async listComments(query, now, actorId) {
      if (!isPublicCommentTarget(query.target, now)) {
        return null
      }
      const topLevel = [...comments.values()]
        .filter(
          (comment) =>
            comment.parentId === null &&
            sameTarget(comment.target, query.target),
        )
        .sort(
          (left, right) =>
            left.createdAt.localeCompare(right.createdAt) ||
            left.id.localeCompare(right.id),
        )
      return {
        items: page(topLevel, query.page, query.pageSize).map((comment) =>
          toComment(comment, actorId, false),
        ),
        page: query.page,
        pageSize: query.pageSize,
        total: topLevel.length,
      }
    },

    createComment(input, mutation, now) {
      return serializeWrite(
        async (): Promise<PublicDiscussionCommentMutationResult> => {
          const act = actForCommentTarget(input.target)
          if (
            !act ||
            !isPublicAct(act, now) ||
            actLifecycle(act, now) !== 'open'
          ) {
            return failure('target-not-open')
          }
          if (input.parentId) {
            const parent = comments.get(input.parentId)
            if (!parent) {
              return failure('not-found')
            }
            if (!sameTarget(parent.target, input.target)) {
              return failure('parent-target-mismatch')
            }
            if (parent.parentId !== null) {
              return failure('reply-depth-exceeded')
            }
          }
          const timestamp = mutation.occurredAt.toISOString()
          const comment: PublicDiscussionCommentRecord = {
            id: nextId(),
            target: clone(input.target),
            parentId: input.parentId,
            actor: {
              id: mutation.actor.id,
              displayName: mutation.actor.displayName ?? 'Учасник громади',
            },
            message: input.message,
            moderation: 'visible',
            createdAt: timestamp,
            updatedAt: timestamp,
          }
          await recordAudit(
            createAudit(
              'public-discussions.comment.created',
              { type: 'comment', id: comment.id },
              mutation,
              { parentId: comment.parentId },
            ),
          )
          comments.set(comment.id, clone(comment))
          return {
            kind: 'saved',
            comment: toComment(comment, mutation.actor.id, true),
          }
        },
      )
    },

    setReaction(target, reaction, mutation, now) {
      return serializeWrite(
        async (): Promise<PublicDiscussionReactionMutationResult> => {
          if (!isOpenReactionTarget(target, now)) {
            return failure('target-not-open')
          }
          const key = reactionKey(target, mutation.actor.id)
          const previous = reactions.get(key)?.reaction ?? 'none'
          const next: PublicDiscussionReaction =
            previous === reaction ? 'none' : reaction
          const action =
            next === 'none'
              ? 'public-discussions.reaction.removed'
              : previous === 'none'
                ? 'public-discussions.reaction.set'
                : 'public-discussions.reaction.changed'
          await recordAudit(
            createAudit(
              action,
              { type: 'reaction', id: targetKey(target) },
              mutation,
              { reaction: next, previousReaction: previous },
            ),
          )
          if (next === 'none') {
            reactions.delete(key)
          } else {
            reactions.set(key, {
              target: clone(target),
              actorId: mutation.actor.id,
              reaction: next,
            })
          }
          return {
            kind: 'saved',
            result: reactionResult(target, mutation.actor.id),
          }
        },
      )
    },

    removeReaction(target, mutation, now) {
      return serializeWrite(
        async (): Promise<PublicDiscussionReactionMutationResult> => {
          if (!isOpenReactionTarget(target, now)) {
            return failure('target-not-open')
          }
          const key = reactionKey(target, mutation.actor.id)
          const previous = reactions.get(key)?.reaction ?? 'none'
          if (previous === 'none') {
            return {
              kind: 'saved',
              result: reactionResult(target, mutation.actor.id),
            }
          }
          await recordAudit(
            createAudit(
              'public-discussions.reaction.removed',
              { type: 'reaction', id: targetKey(target) },
              mutation,
              { previousReaction: previous },
            ),
          )
          reactions.delete(key)
          return {
            kind: 'saved',
            result: reactionResult(target, mutation.actor.id),
          }
        },
      )
    },

    async getSettings() {
      return clone(settings)
    },

    updateSettings(expectedRevision, input, mutation) {
      return serializeWrite(
        async (): Promise<PublicDiscussionSettingsMutationResult> => {
          if (settings.revision !== expectedRevision) {
            return failure('revision-conflict')
          }
          const about = resolveContent(input.about)
          if ('kind' in about) {
            return about
          }
          const next = {
            ...settings,
            about: clone(about.document),
            aboutHtml: about.html,
            revision: settings.revision + 1,
            updatedAt: mutation.occurredAt.toISOString(),
          }
          await recordAudit(
            createAudit(
              'public-discussions.settings.updated',
              { type: 'settings', id: 'default' },
              mutation,
              {
                previousRevision: settings.revision,
                revision: next.revision,
              },
            ),
          )
          settings = clone(next)
          return { kind: 'saved', settings: clone(settings) }
        },
      )
    },

    async adminReferences() {
      return {
        categories: [...categories.values()]
          .sort(compareDictionaries)
          .map(clone),
        types: [...types.values()].sort(compareDictionaries).map(clone),
        tags: [...tags.values()].sort(compareDictionaries).map(clone),
        communityStructureUnits: [...communityStructureUnits.values()].map(
          clone,
        ),
        enterprises: [...enterprises.values()].map(clone),
        documents: [...documents.values()].map(clone),
      }
    },

    async listAdminActs(query, now) {
      const search = normalizeSearch(query.query)
      const filtered = [...acts.values()]
        .filter((act) => {
          const lifecycle = actLifecycle(act, now)
          const haystack =
            `${act.title} ${stripHtml(act.introHtml)}`.toLocaleLowerCase(
              'uk-UA',
            )
          return (
            (!search || haystack.includes(search)) &&
            (query.lifecycle.length === 0 ||
              query.lifecycle.includes(lifecycle)) &&
            (query.visibility.length === 0 ||
              query.visibility.includes(act.visibility)) &&
            (query.typeIds.length === 0 ||
              query.typeIds.includes(act.typeId)) &&
            (query.tagIds.length === 0 ||
              act.tagIds.some((id) => query.tagIds.includes(id))) &&
            (!query.openedFrom ||
              Date.parse(act.opensAt) >= Date.parse(query.openedFrom)) &&
            (!query.openedTo ||
              Date.parse(act.opensAt) <= Date.parse(query.openedTo))
          )
        })
        .sort(
          (left, right) =>
            right.updatedAt.localeCompare(left.updatedAt) ||
            left.id.localeCompare(right.id),
        )
      return {
        items: page(filtered, query.page, query.pageSize).map((act) =>
          toActCard(act, now),
        ),
        page: query.page,
        pageSize: query.pageSize,
        total: filtered.length,
      }
    },

    async findAdminAct(id, now, actorId) {
      const act = acts.get(id)
      return act ? toAdminAct(act, now, actorId) : null
    },

    createAct(input, mutation, now) {
      return serializeWrite(
        async (): Promise<PublicDiscussionActMutationResult> => {
          const referenceFailure = validateActReferences(input)
          if (referenceFailure) {
            return failure(referenceFailure)
          }
          const intro = resolveContent(input.intro)
          if ('kind' in intro) {
            return intro
          }
          const sections = buildSections(input.sections, null)
          if (sections.kind !== 'saved') {
            return sections
          }
          const timestamp = mutation.occurredAt.toISOString()
          const act: PublicDiscussionActRecord = {
            id: nextId(),
            legacyId: null,
            title: input.title,
            lifecycle: 'draft',
            visibility: 'hidden',
            intro: clone(intro.document),
            introHtml: intro.html,
            categoryId: input.categoryId,
            typeId: input.typeId,
            tagIds: [...input.tagIds],
            author: clone(input.author),
            initiator: clone(input.initiator),
            opensAt: input.opensAt,
            closesAt: input.closesAt,
            sections: sections.sections,
            relatedDocumentIds: [...input.relatedDocumentIds],
            revision: 0,
            createdAt: timestamp,
            updatedAt: timestamp,
            archivedAt: null,
            closedAt: null,
            closeReason: null,
          }
          return saveAct(
            null,
            act,
            'public-discussions.act.created',
            mutation,
            now,
          )
        },
      )
    },

    updateAct(id, expectedRevision, input, mutation, now) {
      return serializeWrite(
        async (): Promise<PublicDiscussionActMutationResult> => {
          const current = acts.get(id)
          if (!current) {
            return failure('not-found')
          }
          if (current.revision !== expectedRevision) {
            return failure('revision-conflict')
          }
          if (current.lifecycle !== 'draft') {
            return failure('invalid-state')
          }
          const referenceFailure = validateActReferences(input)
          if (referenceFailure) {
            return failure(referenceFailure)
          }
          const intro = resolveContent(input.intro)
          if ('kind' in intro) {
            return intro
          }
          const sections = buildSections(input.sections, current)
          if (sections.kind !== 'saved') {
            return sections
          }
          const next: PublicDiscussionActRecord = {
            ...current,
            title: input.title,
            intro: clone(intro.document),
            introHtml: intro.html,
            categoryId: input.categoryId,
            typeId: input.typeId,
            tagIds: [...input.tagIds],
            author: clone(input.author),
            initiator: clone(input.initiator),
            opensAt: input.opensAt,
            closesAt: input.closesAt,
            sections: sections.sections,
            relatedDocumentIds: [...input.relatedDocumentIds],
            revision: current.revision + 1,
            updatedAt: mutation.occurredAt.toISOString(),
          }
          return saveAct(
            current,
            next,
            'public-discussions.act.updated',
            mutation,
            now,
          )
        },
      )
    },

    scheduleAct(id, expectedRevision, mutation, now) {
      return changeAct(id, expectedRevision, mutation, now, (current) => {
        if (
          current.lifecycle !== 'draft' ||
          now.getTime() >= Date.parse(current.closesAt)
        ) {
          return failure('invalid-state')
        }
        const referenceFailure = validateStoredActReferences(current)
        if (referenceFailure) {
          return failure(referenceFailure)
        }
        return {
          action: 'public-discussions.act.scheduled',
          next: {
            ...current,
            lifecycle: 'scheduled',
            revision: current.revision + 1,
            updatedAt: mutation.occurredAt.toISOString(),
          },
        }
      })
    },

    closeAct(id, expectedRevision, reason, mutation, now) {
      return changeAct(id, expectedRevision, mutation, now, (current) => {
        if (actLifecycle(current, now) !== 'open') {
          return failure('invalid-state')
        }
        return {
          action: 'public-discussions.act.closed',
          reason,
          next: {
            ...current,
            lifecycle: 'closed',
            closedAt: mutation.occurredAt.toISOString(),
            closeReason: reason,
            revision: current.revision + 1,
            updatedAt: mutation.occurredAt.toISOString(),
          },
        }
      })
    },

    changeActVisibility(id, expectedRevision, visibility, mutation, now) {
      return changeAct(id, expectedRevision, mutation, now, (current) => {
        if (
          current.lifecycle === 'archived' ||
          current.visibility === visibility
        ) {
          return failure('invalid-state')
        }
        return {
          action: 'public-discussions.act.visibility-changed',
          next: {
            ...current,
            visibility,
            revision: current.revision + 1,
            updatedAt: mutation.occurredAt.toISOString(),
          },
        }
      })
    },

    archiveAct(id, expectedRevision, mutation, now) {
      return changeAct(id, expectedRevision, mutation, now, (current) => {
        if (current.lifecycle === 'archived') {
          return failure('invalid-state')
        }
        return {
          action: 'public-discussions.act.archived',
          next: {
            ...current,
            lifecycle: 'archived',
            visibility: 'hidden',
            archivedAt: mutation.occurredAt.toISOString(),
            revision: current.revision + 1,
            updatedAt: mutation.occurredAt.toISOString(),
          },
        }
      })
    },

    async listAdminConsultations(query, now) {
      const search = normalizeSearch(query.query)
      const filtered = [...consultations.values()]
        .filter((consultation) => {
          const timing =
            Date.parse(consultation.startsAt) > now.getTime()
              ? 'upcoming'
              : 'past'
          return (
            (!search ||
              `${consultation.title} ${consultation.address.displayLabel}`
                .toLocaleLowerCase('uk-UA')
                .includes(search)) &&
            (query.timing === 'all' || query.timing === timing) &&
            (!query.startsFrom ||
              Date.parse(consultation.startsAt) >=
                Date.parse(query.startsFrom)) &&
            (!query.startsTo ||
              Date.parse(consultation.startsAt) <= Date.parse(query.startsTo))
          )
        })
        .sort(
          (left, right) =>
            left.startsAt.localeCompare(right.startsAt) ||
            left.id.localeCompare(right.id),
        )
      return {
        items: page(filtered, query.page, query.pageSize).map((consultation) =>
          toConsultationCard(consultation, now),
        ),
        page: query.page,
        pageSize: query.pageSize,
        total: filtered.length,
      }
    },

    async listAdminComments(
      query: PublicDiscussionModerationListInput,
    ): Promise<PublicDiscussionModerationList> {
      const search = normalizeSearch(query.query)
      const filtered = [...comments.values()]
        .map((comment) => {
          const act = actForCommentTarget(comment.target)
          if (!act) {
            throw new Error(
              `Public Discussions comment target ${comment.target.kind}:${comment.target.id} is missing.`,
            )
          }
          return {
            actId: act.id,
            comment,
            targetLabel: commentTargetLabel(comment.target),
          }
        })
        .filter(
          ({ comment, targetLabel }) =>
            (query.moderation.length === 0 ||
              query.moderation.includes(comment.moderation)) &&
            (query.targetKinds.length === 0 ||
              query.targetKinds.includes(comment.target.kind)) &&
            (!search ||
              `${comment.message} ${comment.actor.displayName} ${targetLabel}`
                .toLocaleLowerCase('uk-UA')
                .includes(search)),
        )
        .sort(
          (left, right) =>
            right.comment.createdAt.localeCompare(left.comment.createdAt) ||
            left.comment.id.localeCompare(right.comment.id),
        )

      return {
        items: page(filtered, query.page, query.pageSize).map(
          ({ actId, comment, targetLabel }) => ({
            id: comment.id,
            target: clone(comment.target),
            actId,
            targetLabel,
            parentId: comment.parentId,
            actor: clone(comment.actor),
            message: comment.message,
            moderation: comment.moderation,
            createdAt: comment.createdAt,
            updatedAt: comment.updatedAt,
          }),
        ),
        page: query.page,
        pageSize: query.pageSize,
        total: filtered.length,
      }
    },

    async findAdminConsultation(id, now) {
      const consultation = consultations.get(id)
      return consultation ? toAdminConsultation(consultation, now) : null
    },

    createConsultation(input, mutation, now) {
      return serializeWrite(
        async (): Promise<PublicDiscussionConsultationMutationResult> => {
          const referenceFailure = validateConsultationReferences(input)
          if (referenceFailure) {
            return failure(referenceFailure)
          }
          const description = resolveContent(input.description)
          if ('kind' in description) {
            return description
          }
          const timestamp = mutation.occurredAt.toISOString()
          const consultation: PublicDiscussionConsultationRecord = {
            id: nextId(),
            legacyId: null,
            title: input.title,
            description: clone(description.document),
            descriptionHtml: description.html,
            startsAt: input.startsAt,
            visibility: input.visibility,
            initiator: input.initiator ? clone(input.initiator) : null,
            address: clone(input.address),
            addressNote: input.addressNote,
            actIds: [...input.actIds],
            revision: 0,
            createdAt: timestamp,
            updatedAt: timestamp,
            archivedAt: null,
          }
          await recordAudit(
            createAudit(
              'public-discussions.consultation.created',
              { type: 'consultation', id: consultation.id },
              mutation,
              { revision: 0, visibility: consultation.visibility },
            ),
          )
          consultations.set(consultation.id, clone(consultation))
          return {
            kind: 'saved',
            consultation: toAdminConsultation(consultation, now),
          }
        },
      )
    },

    updateConsultation(id, expectedRevision, input, mutation, now) {
      return serializeWrite(
        async (): Promise<PublicDiscussionConsultationMutationResult> => {
          const current = consultations.get(id)
          if (!current) {
            return failure('not-found')
          }
          if (current.revision !== expectedRevision) {
            return failure('revision-conflict')
          }
          if (current.archivedAt !== null) {
            return failure('invalid-state')
          }
          const referenceFailure = validateConsultationReferences(input)
          if (referenceFailure) {
            return failure(referenceFailure)
          }
          const description = resolveContent(input.description)
          if ('kind' in description) {
            return description
          }
          const next: PublicDiscussionConsultationRecord = {
            ...current,
            title: input.title,
            description: clone(description.document),
            descriptionHtml: description.html,
            startsAt: input.startsAt,
            visibility: input.visibility,
            initiator: input.initiator ? clone(input.initiator) : null,
            address: clone(input.address),
            addressNote: input.addressNote,
            actIds: [...input.actIds],
            revision: current.revision + 1,
            updatedAt: mutation.occurredAt.toISOString(),
          }
          await recordAudit(
            createAudit(
              'public-discussions.consultation.updated',
              { type: 'consultation', id },
              mutation,
              {
                previousRevision: current.revision,
                revision: next.revision,
                visibility: next.visibility,
              },
            ),
          )
          consultations.set(id, clone(next))
          return {
            kind: 'saved',
            consultation: toAdminConsultation(next, now),
          }
        },
      )
    },

    archiveConsultation(id, expectedRevision, mutation, now) {
      return serializeWrite(
        async (): Promise<PublicDiscussionConsultationMutationResult> => {
          const current = consultations.get(id)
          if (!current) {
            return failure('not-found')
          }
          if (current.revision !== expectedRevision) {
            return failure('revision-conflict')
          }
          if (current.archivedAt !== null) {
            return failure('invalid-state')
          }
          const next: PublicDiscussionConsultationRecord = {
            ...current,
            archivedAt: mutation.occurredAt.toISOString(),
            revision: current.revision + 1,
            updatedAt: mutation.occurredAt.toISOString(),
          }
          await recordAudit(
            createAudit(
              'public-discussions.consultation.archived',
              { type: 'consultation', id },
              mutation,
              {
                previousRevision: current.revision,
                revision: next.revision,
                visibility: next.visibility,
              },
            ),
          )
          consultations.set(id, clone(next))
          return {
            kind: 'saved',
            consultation: toAdminConsultation(next, now),
          }
        },
      )
    },

    moderateComment(commentId, expectedUpdatedAt, moderation, mutation) {
      return serializeWrite(
        async (): Promise<PublicDiscussionCommentMutationResult> => {
          const current = comments.get(commentId)
          if (!current) {
            return failure('not-found')
          }
          if (current.updatedAt !== expectedUpdatedAt) {
            return failure('revision-conflict')
          }
          if (current.moderation === moderation) {
            return failure('invalid-state')
          }
          const next: PublicDiscussionCommentRecord = {
            ...current,
            moderation,
            updatedAt: mutation.occurredAt.toISOString(),
          }
          await recordAudit(
            createAudit(
              'public-discussions.comment.moderated',
              { type: 'comment', id: commentId },
              mutation,
              { parentId: next.parentId },
            ),
          )
          comments.set(commentId, clone(next))
          return {
            kind: 'saved',
            comment: toComment(next, mutation.actor.id, true),
          }
        },
      )
    },

    async listDictionaries(kind, includeInactive) {
      return [...dictionaryMap(kind).values()]
        .filter((value) => includeInactive || value.isActive)
        .sort(compareDictionaries)
        .map(clone)
    },

    createDictionary(kind, input, mutation) {
      return serializeWrite(
        async (): Promise<PublicDiscussionDictionaryMutationResult> => {
          const values = dictionaryMap(kind)
          const normalizedName = normalizeSearch(input.name)
          if (
            [...values.values()].some(
              (value) => normalizeSearch(value.name) === normalizedName,
            )
          ) {
            return failure('name-conflict')
          }
          const timestamp = mutation.occurredAt.toISOString()
          const dictionary: PublicDiscussionDictionary = {
            id: nextId(),
            name: input.name,
            color: input.color,
            isActive: true,
            revision: 0,
            createdAt: timestamp,
            updatedAt: timestamp,
          }
          await recordAudit(
            createAudit(
              'public-discussions.dictionary.created',
              { type: kind, id: dictionary.id },
              mutation,
              { revision: 0 },
            ),
          )
          values.set(dictionary.id, clone(dictionary))
          return { kind: 'saved', dictionary: clone(dictionary) }
        },
      )
    },

    updateDictionary(kind, id, expectedRevision, input, mutation) {
      return serializeWrite(
        async (): Promise<PublicDiscussionDictionaryMutationResult> => {
          const values = dictionaryMap(kind)
          const current = values.get(id)
          if (!current) {
            return failure('not-found')
          }
          if (current.revision !== expectedRevision) {
            return failure('revision-conflict')
          }
          const normalizedName = normalizeSearch(input.name)
          if (
            [...values.values()].some(
              (value) =>
                value.id !== id &&
                normalizeSearch(value.name) === normalizedName,
            )
          ) {
            return failure('name-conflict')
          }
          const next: PublicDiscussionDictionary = {
            ...current,
            name: input.name,
            color: input.color,
            revision: current.revision + 1,
            updatedAt: mutation.occurredAt.toISOString(),
          }
          await recordAudit(
            createAudit(
              'public-discussions.dictionary.updated',
              { type: kind, id },
              mutation,
              {
                previousRevision: current.revision,
                revision: next.revision,
              },
            ),
          )
          values.set(id, clone(next))
          return { kind: 'saved', dictionary: clone(next) }
        },
      )
    },

    changeDictionaryState(kind, id, expectedRevision, isActive, mutation) {
      return serializeWrite(
        async (): Promise<PublicDiscussionDictionaryMutationResult> => {
          const values = dictionaryMap(kind)
          const current = values.get(id)
          if (!current) {
            return failure('not-found')
          }
          if (current.revision !== expectedRevision) {
            return failure('revision-conflict')
          }
          if (current.isActive === isActive) {
            return failure('invalid-state')
          }
          if (!isActive && dictionaryInUse(kind, id)) {
            return failure('in-use')
          }
          const next: PublicDiscussionDictionary = {
            ...current,
            isActive,
            revision: current.revision + 1,
            updatedAt: mutation.occurredAt.toISOString(),
          }
          await recordAudit(
            createAudit(
              isActive
                ? 'public-discussions.dictionary.reactivated'
                : 'public-discussions.dictionary.deactivated',
              { type: kind, id },
              mutation,
              {
                previousRevision: current.revision,
                revision: next.revision,
              },
            ),
          )
          values.set(id, clone(next))
          return { kind: 'saved', dictionary: clone(next) }
        },
      )
    },

    listAuditEvents() {
      return auditEvents.map(clone)
    },
  }
}
