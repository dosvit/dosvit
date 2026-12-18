import { createHash } from 'node:crypto'
import { extname } from 'node:path'

import { checksumJson } from '../canonical-json'
import type { JsonValue, LegacyRecordIdentity } from '../migration-model'
import { convertLegacyStaticPageHtml } from '../static-pages/static-pages-rich-text'
import type { VerifiedPetitionsTransformDecisions } from './petitions-decisions'
import { PetitionsImportError } from './petitions-error'
import type {
  PetitionsImportedActor,
  PetitionsImportedLifecycle,
  PetitionsIssue,
  PetitionsMigrationValue,
  PetitionsPlan,
  PetitionsPlannedObject,
  PetitionsPlanRecord,
} from './petitions-model'
import type { VerifiedPetitionsSourceExport } from './petitions-source'
import { selectPetitionsSourceAdapter } from './petitions-version'

type TargetIdFor = (identity: LegacyRecordIdentity) => string
type SourceIdentity = {
  readonly entityType: string
  readonly legacyId: string
}
type SourceRecords = VerifiedPetitionsSourceExport['source']['records']
type SourcePetition = SourceRecords['petitions'][number]

class Issues {
  readonly values: PetitionsIssue[] = []

  add(
    identity: SourceIdentity,
    issue: Omit<PetitionsIssue, 'entityType' | 'legacyId'>,
  ): void {
    this.values.push({ ...identity, ...issue })
  }
}

const identity = (entityType: string, legacyId: string): SourceIdentity => ({
  entityType,
  legacyId,
})

const targetIdentity = (
  entityType: string,
  legacyId: string,
): LegacyRecordIdentity => ({ entityType, legacyId })

const lifecycleBySource = {
  ON_MODERATION: 'pending-moderation',
  COLLECTING_SIGNATURES: 'collecting',
  NOT_ENOUGH_SIGNATURES: 'insufficient-support',
  ON_APPROVAL: 'awaiting-response',
  ANSWERED: 'answered',
  REJECTED: 'rejected',
} as const satisfies Readonly<Record<string, PetitionsImportedLifecycle>>

const normalizedDay = {
  MONDAY: 'monday',
  TUESDAY: 'tuesday',
  WEDNESDAY: 'wednesday',
  THURSDAY: 'thursday',
  FRIDAY: 'friday',
  SATURDAY: 'saturday',
  SUNDAY: 'sunday',
} as const

const exactText = (
  value: string | null,
  options: {
    readonly identity: SourceIdentity
    readonly path: string
    readonly maximum: number
    readonly issues: Issues
  },
): string => {
  if (
    value === null ||
    value.length === 0 ||
    value.length > options.maximum ||
    value.trim() !== value
  ) {
    options.issues.add(options.identity, {
      severity: 'blocker',
      code: 'invalid-target-value',
      path: options.path,
      message: 'Required legacy text does not fit the target exactly',
    })
    return 'Invalid legacy value'
  }
  return value
}

const ukrainianTranslation = <
  Translation extends {
    readonly lang: string
    readonly body?: string | undefined
    readonly name?: string | undefined
  },
>(
  translations: readonly Translation[],
  sourceIdentity: SourceIdentity,
  field: 'body' | 'name',
  issues: Issues,
): string => {
  const candidates = translations.filter(({ lang }) => lang === 'uk')
  const value = candidates[0]?.[field]
  if (candidates.length !== 1 || typeof value !== 'string') {
    issues.add(sourceIdentity, {
      severity: 'blocker',
      code: 'invalid-ukrainian-translation',
      path: `translations.${field}`,
      message: 'Expected exactly one Ukrainian translation with the field',
    })
    return '<p>Invalid legacy translation</p>'
  }
  return value
}

const textFromJson = (value: JsonValue): string => {
  if (Array.isArray(value)) {
    return value.map(textFromJson).filter(Boolean).join(' ')
  }
  if (typeof value !== 'object' || value === null) {
    return ''
  }
  const record = value as Readonly<Record<string, JsonValue>>
  if (record.type === 'text' && typeof record.text === 'string') {
    return record.text
  }
  return Object.values(record).map(textFromJson).filter(Boolean).join(' ')
}

const richText = (
  html: string,
  sourceIdentity: SourceIdentity,
  path: string,
  issues: Issues,
): {
  readonly content: JsonValue
  readonly html: string
  readonly text: string
} => {
  try {
    const converted = convertLegacyStaticPageHtml(html, {
      entityType: sourceIdentity.entityType,
      legacyId: sourceIdentity.legacyId,
      path,
    })
    for (const sourceIssue of converted.issues) {
      issues.add(sourceIdentity, {
        severity: sourceIssue.severity,
        code: 'invalid-rich-text',
        path: sourceIssue.path,
        message: 'Legacy rich text requires reviewed normalization',
      })
    }
    const content = converted.document as unknown as JsonValue
    return {
      content,
      html: converted.html,
      text: textFromJson(content).trim(),
    }
  } catch {
    issues.add(sourceIdentity, {
      severity: 'blocker',
      code: 'invalid-rich-text',
      path,
      message: 'Legacy rich text cannot be parsed safely',
    })
    const content = {
      type: 'doc',
      content: [{ type: 'paragraph' }],
    } as const
    return { content, html: '<p></p>', text: '' }
  }
}

const duplicateIdentityIssues = (
  groups: readonly {
    readonly entityType: string
    readonly values: readonly { readonly id: string }[]
  }[],
  issues: Issues,
): void => {
  for (const group of groups) {
    const seen = new Set<string>()
    for (const value of group.values) {
      if (seen.has(value.id)) {
        issues.add(identity(group.entityType, value.id), {
          severity: 'blocker',
          code: 'duplicate-source-identity',
          path: 'id',
          message: 'Source identity appears more than once',
        })
      }
      seen.add(value.id)
    }
  }
}

const uniqueDecisionMap = <Value>(
  values: readonly Value[],
  keyFor: (value: Value) => string,
  label: string,
): ReadonlyMap<string, Value> => {
  const result = new Map<string, Value>()
  for (const value of values) {
    const key = keyFor(value)
    if (result.has(key)) {
      throw new PetitionsImportError(
        'PETITIONS_DECISION_DUPLICATE',
        `Petitions reviewed decisions contain a duplicate ${label}`,
      )
    }
    result.set(key, value)
  }
  return result
}

const resolveActor = (
  input: {
    readonly userEntityId: string | null
    readonly userTemp: string | null
  },
  sourceIdentity: SourceIdentity,
  records: SourceRecords,
  issues: Issues,
): PetitionsImportedActor => {
  const user = input.userEntityId
    ? records.users.find(({ entityId }) => entityId === input.userEntityId)
    : null
  if (input.userEntityId && !user) {
    issues.add(sourceIdentity, {
      severity: 'blocker',
      code: 'unresolved-actor',
      path: 'userEntityId',
      message: 'Legacy user relation does not resolve to a local user row',
    })
  }
  if (user && input.userTemp && user.externalId !== input.userTemp) {
    issues.add(sourceIdentity, {
      severity: 'blocker',
      code: 'relation-user-temp-conflict',
      path: 'userTemp',
      message: 'Legacy user relation and transitional user identifier disagree',
    })
  }
  const externalId = user?.externalId ?? input.userTemp
  const candidates = records.actorMappings.filter(
    (mapping) =>
      (input.userEntityId !== null &&
        mapping.userEntityId === input.userEntityId) ||
      (externalId !== null && mapping.externalId === externalId),
  )
  const candidate = candidates[0]
  if (!candidate || candidates.length !== 1) {
    issues.add(sourceIdentity, {
      severity: 'blocker',
      code: 'unresolved-actor',
      path: 'actorMapping',
      message: 'Legacy identity does not resolve to one reviewed target actor',
    })
    return {
      actorId: '00000000-0000-4000-8000-000000000000',
      displayName: 'Unresolved legacy actor',
      email: null,
      phone: null,
    }
  }
  return {
    actorId: candidate.targetActorId,
    displayName: candidate.displayName,
    email: candidate.email,
    phone: candidate.phone,
  }
}

const profileRequirements = (
  settings: SourceRecords['settings'][number],
  decisions: VerifiedPetitionsTransformDecisions,
  issues: Issues,
): JsonValue => {
  const restrictions = settings.restrictions
  if (!restrictions?.appliesTo) {
    issues.add(identity('settings', settings.id), {
      severity: 'blocker',
      code: 'invalid-target-value',
      path: 'restrictions',
      message: 'Legacy profile restrictions are missing',
    })
  }
  const addressMode = {
    ADDRESS_REGISTRATION: 'registration',
    ADDRESS_LIVING: 'living',
    ANY: 'either',
    BOTH: 'both',
    NONE: 'none',
  }[restrictions?.appliesTo ?? 'NONE']
  return {
    addressMode,
    requireBirthDate: restrictions?.userData.birth ?? false,
    requirePhone: restrictions?.userData.phone ?? false,
    requireEmail: restrictions?.userData.email ?? false,
    prohibitAuthorSignature: decisions.prohibitAuthorSignature,
  }
}

const categoryCode = (legacyId: string): string =>
  `legacy-${createHash('sha256').update(legacyId).digest('hex').slice(0, 16)}`

const extensionFor = (filename: string): string => {
  const extension = extname(filename).toLowerCase()
  return /^\.[a-z0-9]{1,16}$/.test(extension) ? extension : '.bin'
}

const buildReferencedFiles = (input: {
  readonly petition: SourcePetition
  readonly records: SourceRecords
  readonly municipalityId: string
  readonly targetIdFor: TargetIdFor
  readonly petitionTargetId: string
  readonly recordsOut: PetitionsPlanRecord[]
  readonly objects: PetitionsPlannedObject[]
  readonly plannedFileIds: Set<string>
  readonly issues: Issues
}): void => {
  const relations: {
    readonly relationId: string
    readonly fileId: string | null
    readonly title: string | null
    readonly role: 'cover' | 'gallery' | 'document' | 'response'
    readonly position: number
  }[] = []
  if (input.petition.photoFileId) {
    relations.push({
      relationId: input.petition.photoFileId,
      fileId: input.petition.photoFileId,
      title: null,
      role: 'cover',
      position: 0,
    })
  }
  for (const [role, attachmentIds] of [
    ['gallery', input.petition.galleryAttachmentIds],
    ['document', input.petition.attachmentIds],
    ['response', input.petition.responseAttachmentIds],
  ] as const) {
    for (const [position, attachmentId] of attachmentIds.entries()) {
      const attachment = input.records.attachments.find(
        ({ id }) => id === attachmentId,
      )
      if (!attachment) {
        input.issues.add(identity('petition', input.petition.id), {
          severity: 'blocker',
          code: 'invalid-file-relation',
          path: `${role}[${position}]`,
          message: 'Petition attachment relation does not resolve',
        })
      }
      relations.push({
        relationId: attachmentId,
        fileId: attachment?.fileId ?? null,
        title: attachment?.title ?? null,
        role,
        position,
      })
    }
  }

  for (const relation of relations) {
    const file = input.records.files.find(({ id }) => id === relation.fileId)
    if (!file?.sourceObject) {
      input.issues.add(identity('petition-file', relation.relationId), {
        severity: 'blocker',
        code: file ? 'missing-object-evidence' : 'invalid-file-relation',
        path: 'file',
        message: 'Referenced legacy file lacks reviewed source bytes',
      })
      continue
    }
    const objectIdentity = targetIdentity('petition-stored-object', file.id)
    const objectId = input.targetIdFor(objectIdentity)
    const objectKey = `originals/${input.municipalityId}/petitions/${objectId}${extensionFor(file.filename)}`
    if (!input.plannedFileIds.has(file.id)) {
      input.plannedFileIds.add(file.id)
      input.objects.push({
        source: file.sourceObject,
        target: {
          municipalityId: input.municipalityId,
          objectId,
          objectKey,
          mediaType: file.mimetype,
        },
      })
      input.recordsOut.push({
        identity: objectIdentity,
        value: {
          kind: 'stored-object',
          municipalityId: input.municipalityId,
          ownerFeature: 'petitions',
          objectKey,
          originalName: file.filename,
          mediaType: file.mimetype,
          sizeBytes: file.sourceObject.byteSize,
          sha256: file.sourceObject.sha256,
          state: 'ready',
          createdAt: file.createdAt,
          readyAt: file.createdAt,
        },
      })
    }
    input.recordsOut.push({
      identity: targetIdentity(
        'petition-file',
        `${input.petition.id}:${relation.role}:${relation.relationId}`,
      ),
      value: {
        kind: 'file',
        petitionId: input.petitionTargetId,
        objectId,
        role: relation.role,
        title: relation.title,
        position: relation.position,
        originalName: file.filename,
        mediaType: file.mimetype,
        byteSize: file.sourceObject.byteSize,
      },
    })
  }
}

const addReceptionRecords = (input: {
  readonly records: SourceRecords
  readonly targetIdFor: TargetIdFor
  readonly recordsOut: PetitionsPlanRecord[]
  readonly issues: Issues
}): void => {
  for (const point of input.records.receptionPoints) {
    const pointIdentity = identity('reception-point', point.id)
    const pointTargetId = input.targetIdFor(
      targetIdentity(pointIdentity.entityType, pointIdentity.legacyId),
    )
    const name = exactText(
      ukrainianTranslation(
        point.translations,
        pointIdentity,
        'name',
        input.issues,
      ),
      {
        identity: pointIdentity,
        path: 'name',
        maximum: 300,
        issues: input.issues,
      },
    )
    const address = point.geoAddress
    if (!address || (address.lat === null) !== (address.lon === null)) {
      input.issues.add(pointIdentity, {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'geoAddress',
        message: 'Reception address is missing or has incomplete coordinates',
      })
    }
    const displayLabel = [
      address?.street,
      address?.building,
      address?.city,
      address?.state,
      address?.country,
    ]
      .filter((part): part is string => Boolean(part))
      .join(', ')
    input.recordsOut.push({
      identity: targetIdentity('petition-reception-point', point.id),
      value: {
        kind: 'reception-point',
        name,
        address: {
          displayLabel: displayLabel || name,
          provider: 'manual',
          providerPlaceId: null,
          country: address?.country ?? null,
          countryCode: address?.countryCode ?? null,
          region: address?.state ?? null,
          district: address?.district ?? null,
          locality: address?.city ?? null,
          street: address?.street ?? null,
          building: address?.building ?? null,
          apartment: address?.apartment ?? null,
          postcode: address?.postcode ?? null,
          latitude: address?.lat ?? null,
          longitude: address?.lon ?? null,
        },
        isActive: point.display === 'ACTIVE',
        position: point.order,
        revision: 0,
        createdAt: point.createdAt,
        updatedAt: point.updatedAt,
      },
    })
    for (const [position, schedule] of point.schedules.entries()) {
      const displayDays = schedule.workingDays ?? ''
      const displayTime = schedule.workingTime.join(' – ')
      if (!displayDays || !displayTime) {
        input.issues.add(identity('schedule', schedule.id), {
          severity: 'blocker',
          code: 'invalid-target-value',
          path: 'display',
          message: 'Reception schedule lacks exact display text',
        })
      }
      const [startsAt, endsAt] = schedule.workingTime
      const hasNormalizedTime =
        schedule.workingTime.length === 2 &&
        /^([01]\d|2[0-3]):[0-5]\d$/.test(startsAt ?? '') &&
        /^([01]\d|2[0-3]):[0-5]\d$/.test(endsAt ?? '') &&
        (endsAt ?? '') > (startsAt ?? '') &&
        schedule.dayOfWeek !== null
      input.recordsOut.push({
        identity: targetIdentity('petition-reception-schedule', schedule.id),
        value: {
          kind: 'reception-schedule',
          receptionPointId: pointTargetId,
          displayDays: displayDays || 'Invalid legacy schedule',
          displayTime: displayTime || 'Invalid legacy schedule',
          normalizedDay: hasNormalizedTime
            ? normalizedDay[schedule.dayOfWeek as keyof typeof normalizedDay]
            : null,
          startsAt: hasNormalizedTime ? (startsAt ?? null) : null,
          endsAt: hasNormalizedTime ? (endsAt ?? null) : null,
          position,
        },
      })
      input.issues.add(identity('schedule', schedule.id), {
        severity: 'warning',
        code: 'schedule-display-composed',
        path: 'workingTime',
        message: 'Legacy schedule list was composed into target display text',
      })
    }
    const contacts = [
      ...point.phones.map((value) => ({ kind: 'phone' as const, value })),
      ...point.emails.map((value) => ({ kind: 'email' as const, value })),
    ]
    for (const [position, contact] of contacts.entries()) {
      input.recordsOut.push({
        identity: targetIdentity(
          'petition-reception-contact',
          `${point.id}:${contact.kind}:${position}`,
        ),
        value: {
          kind: 'reception-contact',
          receptionPointId: pointTargetId,
          contactKind: contact.kind,
          value: contact.value,
          position,
        },
      })
    }
    if (point.order < 0) {
      input.issues.add(pointIdentity, {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'order',
        message: 'Reception point order is outside the target range',
      })
    }
  }
}

export const buildPetitionsPlan = (
  verified: VerifiedPetitionsSourceExport,
  decisions: VerifiedPetitionsTransformDecisions,
  targetIdFor: TargetIdFor,
): PetitionsPlan => {
  const source = verified.source
  if (decisions.sourceVersion !== source.manifest.sourceVersion) {
    throw new PetitionsImportError(
      'PETITIONS_DECISIONS_VERSION_MISMATCH',
      'Petitions reviewed decisions belong to another serving version',
    )
  }
  const selected = selectPetitionsSourceAdapter(source.manifest.sourceVersion)
  const issues = new Issues()
  const records: PetitionsPlanRecord[] = []
  const objects: PetitionsPlannedObject[] = []
  const plannedFileIds = new Set<string>()
  duplicateIdentityIssues(
    [
      { entityType: 'settings', values: source.records.settings },
      { entityType: 'help', values: source.records.help },
      { entityType: 'category', values: source.records.categories },
      { entityType: 'petition', values: source.records.petitions },
      { entityType: 'vote', values: source.records.votes },
      { entityType: 'history', values: source.records.histories },
      { entityType: 'file', values: source.records.files },
      { entityType: 'attachment', values: source.records.attachments },
      { entityType: 'reception-point', values: source.records.receptionPoints },
    ],
    issues,
  )
  for (const table of source.manifest.abandonedPrefixedTables) {
    issues.add(identity('source-table', table), {
      severity: 'blocker',
      code: 'abandoned-migration-residue',
      path: 'manifest.abandonedPrefixedTables',
      message: 'Abandoned v1 table-prefix residue blocks promotion',
    })
  }

  const settings = source.records.settings[0]
  if (source.records.settings.length !== 1 || !settings) {
    issues.add(identity('settings', 'singleton'), {
      severity: 'blocker',
      code: 'duplicate-settings',
      path: 'settings',
      message: 'Expected exactly one reviewed Settings row',
    })
  }
  const consent = richText(
    decisions.consent.contentHtml,
    identity('reviewed-decision', 'consent'),
    'consent.contentHtml',
    issues,
  )
  if (settings) {
    const threshold = settings.numbersOfSignatures ?? 0
    const duration = settings.daysForSignature ?? 0
    if (threshold <= 0 || duration <= 0 || duration > 3_650) {
      issues.add(identity('settings', settings.id), {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'signaturePolicy',
        message: 'Legacy signature policy is missing or outside target bounds',
      })
    }
    const relatedNewsIds = settings.newsTag
      ? source.records.relatedNewsMappings
          .filter(({ legacyTagId }) => legacyTagId === settings.newsTag)
          .map(({ targetId }) => targetId)
      : []
    const relatedDocumentIds = settings.documentsTag
      ? source.records.relatedDocumentMappings
          .filter(({ legacyTagId }) => legacyTagId === settings.documentsTag)
          .map(({ targetId }) => targetId)
      : []
    if (settings.newsTag && relatedNewsIds.length === 0) {
      issues.add(identity('settings', settings.id), {
        severity: 'blocker',
        code: 'unresolved-cross-feature-reference',
        path: 'newsTag',
        message: 'Legacy News tag has no reviewed target projection',
      })
    }
    if (settings.documentsTag && relatedDocumentIds.length === 0) {
      issues.add(identity('settings', settings.id), {
        severity: 'blocker',
        code: 'unresolved-cross-feature-reference',
        path: 'documentsTag',
        message: 'Legacy Documents tag has no reviewed target projection',
      })
    }
    records.push({
      identity: targetIdentity('petition-settings', settings.id),
      value: {
        kind: 'settings',
        requiredSignatureCount: threshold,
        signatureDurationDays: duration,
        profileRequirements: profileRequirements(settings, decisions, issues),
        consent: {
          content: consent.content,
          contentHtml: consent.html,
          version: decisions.consent.version,
          effectiveAt: decisions.consent.effectiveAt,
        },
        relatedNewsIds,
        relatedDocumentIds,
        revision: 0,
        createdAt: settings.createdAt,
        updatedAt: settings.updatedAt,
      },
    })
  }

  const help = source.records.help[0]
  if (source.records.help.length !== 1 || !help) {
    issues.add(identity('help', 'singleton'), {
      severity: 'blocker',
      code: 'duplicate-help',
      path: 'help',
      message: 'Expected exactly one reviewed Help row',
    })
  }
  if (help) {
    const helpIdentity = identity('help', help.id)
    const converted = richText(
      ukrainianTranslation(help.translations, helpIdentity, 'body', issues),
      helpIdentity,
      'body',
      issues,
    )
    records.push({
      identity: targetIdentity('petition-help', help.id),
      value: {
        kind: 'help',
        content: converted.content,
        contentHtml: converted.html,
        version: decisions.help.version,
        effectiveAt: decisions.help.effectiveAt,
        revision: 0,
        createdAt: help.createdAt,
        updatedAt: help.updatedAt,
      },
    })
  }

  const categoryTargets = new Map<string, string>()
  for (const [position, category] of source.records.categories.entries()) {
    const categoryIdentity = identity('category', category.id)
    const targetId = targetIdFor(
      targetIdentity('petition-category', category.id),
    )
    categoryTargets.set(category.id, targetId)
    const label = exactText(
      ukrainianTranslation(
        category.translations,
        categoryIdentity,
        'name',
        issues,
      ),
      {
        identity: categoryIdentity,
        path: 'label',
        maximum: 200,
        issues,
      },
    )
    if (!/^#[0-9a-f]{6}$/.test(category.color)) {
      issues.add(categoryIdentity, {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'color',
        message: 'Legacy category color does not fit the target',
      })
    }
    records.push({
      identity: targetIdentity('petition-category', category.id),
      value: {
        kind: 'category',
        code: categoryCode(category.id),
        label,
        color: category.color,
        isActive: category.display === 'ACTIVE',
        position,
        revision: 0,
        createdAt: category.createdAt,
        updatedAt: category.updatedAt,
      },
    })
  }
  addReceptionRecords({
    records: source.records,
    targetIdFor,
    recordsOut: records,
    issues,
  })

  const deadlines = uniqueDecisionMap(
    decisions.deadlines,
    ({ petitionId }) => petitionId,
    'deadline',
  )
  const adminSubmitters = uniqueDecisionMap(
    decisions.adminSubmitters,
    ({ petitionId }) => petitionId,
    'admin submitter',
  )
  const duplicateSelections = uniqueDecisionMap(
    decisions.duplicateVoteSelections,
    ({ petitionId }) => petitionId,
    'duplicate Vote selection',
  )
  const expiredReviews = new Set(
    decisions.expiredCollectingReviews.map(({ petitionId }) => petitionId),
  )
  const sourcePetitions = new Map(
    source.records.petitions.map((petition) => [petition.id, petition]),
  )
  for (const petitionId of deadlines.keys()) {
    const petition = sourcePetitions.get(petitionId)
    if (
      !petition ||
      petition.status === null ||
      ['ON_MODERATION', 'REJECTED'].includes(petition.status)
    ) {
      throw new PetitionsImportError(
        'PETITIONS_DECISION_TARGET_INVALID',
        'Petitions reviewed decisions reference an inapplicable source row',
      )
    }
  }
  for (const petitionId of adminSubmitters.keys()) {
    if (sourcePetitions.get(petitionId)?.source !== 'ADMIN') {
      throw new PetitionsImportError(
        'PETITIONS_DECISION_TARGET_INVALID',
        'Petitions reviewed decisions reference an inapplicable source row',
      )
    }
  }
  for (const petitionId of expiredReviews) {
    const petition = sourcePetitions.get(petitionId)
    const deadline = deadlines.get(petitionId)?.signatureDeadlineAt
    if (
      petition?.status !== 'COLLECTING_SIGNATURES' ||
      !deadline ||
      deadline >= source.manifest.capturedAt
    ) {
      throw new PetitionsImportError(
        'PETITIONS_DECISION_TARGET_INVALID',
        'Petitions reviewed decisions reference an inapplicable source row',
      )
    }
  }
  const petitionTargets = new Map(
    source.records.petitions.map((petition) => [
      petition.id,
      targetIdFor(targetIdentity('petition', petition.id)),
    ]),
  )
  const seenNumbers = new Map<number, string>()
  for (const petition of source.records.petitions) {
    const petitionIdentity = identity('petition', petition.id)
    const petitionTargetId = petitionTargets.get(petition.id) as string
    const author = resolveActor(
      petition,
      petitionIdentity,
      source.records,
      issues,
    )
    let submittedBy = author
    if (petition.source === 'ADMIN') {
      const submitterId = adminSubmitters.get(petition.id)?.targetActorId
      const mapping = source.records.actorMappings.find(
        ({ targetActorId }) => targetActorId === submitterId,
      )
      if (!mapping) {
        issues.add(petitionIdentity, {
          severity: 'blocker',
          code: 'unresolved-actor',
          path: 'submittedBy',
          message: 'Staff-created Petition lacks a reviewed submitting actor',
        })
      } else {
        submittedBy = {
          actorId: mapping.targetActorId,
          displayName: mapping.displayName,
          email: mapping.email,
          phone: mapping.phone,
        }
      }
    }
    const number = petition.no ?? 0
    if (number <= 0) {
      issues.add(petitionIdentity, {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'no',
        message: 'Visible legacy Petition number is missing or invalid',
      })
    }
    if (petition.noBak !== null && petition.noBak !== petition.no) {
      issues.add(petitionIdentity, {
        severity: 'blocker',
        code: 'number-backup-disagreement',
        path: 'noBak',
        message: 'Legacy visible and backup Petition numbers disagree',
      })
    }
    const previousNumberOwner = seenNumbers.get(number)
    if (number > 0 && previousNumberOwner) {
      issues.add(petitionIdentity, {
        severity: 'blocker',
        code: 'duplicate-number',
        path: 'no',
        message: 'Visible legacy Petition number is duplicated',
      })
    }
    if (number > 0) {
      seenNumbers.set(number, petition.id)
    }
    const lifecycle = petition.status
      ? lifecycleBySource[petition.status]
      : null
    if (!lifecycle) {
      issues.add(petitionIdentity, {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'status',
        message: 'Legacy Petition lifecycle is missing',
      })
    }
    const categoryId = petition.categoryId
      ? categoryTargets.get(petition.categoryId)
      : undefined
    if (!categoryId) {
      issues.add(petitionIdentity, {
        severity: 'blocker',
        code: 'unresolved-cross-feature-reference',
        path: 'categoryId',
        message: 'Legacy Petition category relation does not resolve',
      })
    }
    const body = richText(petition.body ?? '', petitionIdentity, 'body', issues)
    if (!body.text) {
      issues.add(petitionIdentity, {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'body',
        message: 'Legacy Petition body has no importable text',
      })
    }
    const response = petition.response
      ? richText(petition.response, petitionIdentity, 'response', issues)
      : null
    const decisionDeadline = deadlines.get(petition.id)?.signatureDeadlineAt
    const requiresPublication =
      lifecycle !== null &&
      !['pending-moderation', 'rejected'].includes(lifecycle)
    if (
      requiresPublication &&
      (!petition.publicationDate || !decisionDeadline)
    ) {
      issues.add(petitionIdentity, {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'signatureDeadlineAt',
        message: 'Published legacy Petition lacks a reviewed exact deadline',
      })
    }
    if (
      petition.publicationDate &&
      decisionDeadline &&
      decisionDeadline <= petition.publicationDate
    ) {
      issues.add(petitionIdentity, {
        severity: 'blocker',
        code: 'invalid-date-order',
        path: 'signatureDeadlineAt',
        message: 'Reviewed signature deadline is not after publication',
      })
    }
    if (
      lifecycle === 'collecting' &&
      decisionDeadline &&
      decisionDeadline < source.manifest.capturedAt
    ) {
      issues.add(petitionIdentity, {
        severity: expiredReviews.has(petition.id) ? 'warning' : 'blocker',
        code: 'expired-collecting',
        path: 'status',
        message: expiredReviews.has(petition.id)
          ? 'Expired collecting Petition is preserved for manual review'
          : 'Expired collecting Petition lacks a reviewed cutover decision',
      })
    }
    const responsibleMapping =
      petition.responsible && petition.responsibleType
        ? source.records.responsibilityMappings.find(
            (mapping) =>
              mapping.legacyId === petition.responsible &&
              mapping.legacyType === petition.responsibleType,
          )
        : null
    if (
      (lifecycle === 'awaiting-response' || lifecycle === 'answered') &&
      !responsibleMapping
    ) {
      issues.add(petitionIdentity, {
        severity: 'blocker',
        code: 'unresolved-cross-feature-reference',
        path: 'responsible',
        message: 'Response-stage Petition lacks reviewed responsibility',
      })
    }
    if (
      lifecycle === 'answered' &&
      (!response || !petition.responseDate || !responsibleMapping)
    ) {
      issues.add(petitionIdentity, {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'response',
        message: 'Answered legacy Petition is missing response evidence',
      })
    }
    if (
      lifecycle === 'answered' &&
      petition.responseDate &&
      decisionDeadline &&
      petition.responseDate < decisionDeadline
    ) {
      issues.add(petitionIdentity, {
        severity: 'blocker',
        code: 'invalid-date-order',
        path: 'responseDate',
        message: 'Legacy response predates the reviewed signature deadline',
      })
    }
    const threshold = petition.signatureRequired ?? 0
    const duration = petition.signatureDays ?? 0
    if (threshold <= 0 || duration <= 0 || duration > 3_650) {
      issues.add(petitionIdentity, {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'signaturePolicy',
        message: 'Legacy Petition policy snapshot is missing or invalid',
      })
    }
    records.push({
      identity: targetIdentity('petition', petition.id),
      value: {
        kind: 'petition',
        number,
        source: petition.source === 'CLIENT' ? 'citizen' : 'admin',
        lifecycle: lifecycle ?? 'pending-moderation',
        categoryId: categoryId ?? '00000000-0000-4000-8000-000000000000',
        title: exactText(petition.title, {
          identity: petitionIdentity,
          path: 'title',
          maximum: 300,
          issues,
        }),
        author,
        submittedBy,
        body: body.content,
        bodyHtml: body.html,
        bodyText: body.text,
        response: response?.content ?? null,
        responseHtml: response?.html ?? null,
        responseText: response?.text ?? null,
        responsible: responsibleMapping
          ? {
              kind: responsibleMapping.kind,
              referenceId: responsibleMapping.targetId,
              title: responsibleMapping.title,
              publicPath: responsibleMapping.publicPath,
              isHistorical: responsibleMapping.isHistorical,
            }
          : null,
        requiredSignatureCount: threshold,
        signatureDurationDays: duration,
        publishedAt: requiresPublication ? petition.publicationDate : null,
        signatureDeadlineAt: requiresPublication
          ? (decisionDeadline ?? null)
          : null,
        answeredAt: lifecycle === 'answered' ? petition.responseDate : null,
        legacyNumber: petition.no,
        legacyNumberBackup: petition.noBak,
        revision: 0,
        createdAt: petition.createdAt,
        updatedAt: petition.updatedAt,
      },
    })
    buildReferencedFiles({
      petition,
      records: source.records,
      municipalityId: source.manifest.municipalityId,
      targetIdFor,
      petitionTargetId,
      recordsOut: records,
      objects,
      plannedFileIds,
      issues,
    })
  }

  const unknownHistoryActor: PetitionsImportedActor = {
    actorId: decisions.unknownHistoryActor.targetActorId,
    displayName: decisions.unknownHistoryActor.displayName,
    email: null,
    phone: null,
  }
  for (const event of source.records.histories) {
    if (!event.petitionId || !petitionTargets.has(event.petitionId)) {
      issues.add(identity('history', event.id), {
        severity: 'blocker',
        code: 'orphan-source-row',
        path: 'petitionId',
        message: 'Legacy History does not resolve to a Petition',
      })
    }
  }
  for (const petition of source.records.petitions) {
    const petitionTargetId = petitionTargets.get(petition.id) as string
    const history = source.records.histories
      .filter(({ petitionId }) => petitionId === petition.id)
      .sort(
        (left, right) =>
          left.createdAt.localeCompare(right.createdAt) ||
          left.id.localeCompare(right.id),
      )
    if (history.length === 0) {
      issues.add(identity('petition', petition.id), {
        severity: 'blocker',
        code: 'orphan-source-row',
        path: 'history',
        message: 'Legacy Petition has no immutable status History',
      })
    }
    let previous: PetitionsImportedLifecycle | null = null
    for (const [position, event] of history.entries()) {
      const next = event.status ? lifecycleBySource[event.status] : null
      if (!next || next === previous) {
        issues.add(identity('history', event.id), {
          severity: 'blocker',
          code: 'history-state-mismatch',
          path: 'status',
          message: 'Legacy History contains a missing or duplicate transition',
        })
      }
      issues.add(identity('history', event.id), {
        severity: 'warning',
        code: 'history-actor-unavailable',
        path: 'actor',
        message: 'Legacy History has no actor; reviewed unknown actor is used',
      })
      records.push({
        identity: targetIdentity('petition-lifecycle-event', event.id),
        value: {
          kind: 'lifecycle-event',
          petitionId: petitionTargetId,
          position,
          fromLifecycle: previous,
          toLifecycle: next ?? 'pending-moderation',
          actor: unknownHistoryActor,
          reason: null,
          imported: true,
          createdAt: event.createdAt,
        },
      })
      previous = next ?? previous
    }
    const current = petition.status ? lifecycleBySource[petition.status] : null
    if (previous !== current) {
      issues.add(identity('petition', petition.id), {
        severity: 'warning',
        code: 'history-state-mismatch',
        path: 'history',
        message: 'Final legacy History state differs from Petition state',
      })
    }
  }
  for (const vote of source.records.votes) {
    if (!vote.petitionId || !petitionTargets.has(vote.petitionId)) {
      issues.add(identity('vote', vote.id), {
        severity: 'blocker',
        code: 'orphan-source-row',
        path: 'petitionId',
        message: 'Legacy Vote does not resolve to a Petition',
      })
    }
  }
  const candidateVotes = source.records.votes
    .filter(
      (vote): vote is typeof vote & { readonly petitionId: string } =>
        vote.petitionId !== null && petitionTargets.has(vote.petitionId),
    )
    .map((vote) => ({
      vote,
      actor: resolveActor(
        vote,
        identity('vote', vote.id),
        source.records,
        issues,
      ),
    }))
  const votesBySigner = new Map<string, typeof candidateVotes>()
  for (const candidate of candidateVotes) {
    const key = `${candidate.vote.petitionId}\u001f${candidate.actor.actorId}`
    const group = votesBySigner.get(key) ?? []
    group.push(candidate)
    votesBySigner.set(key, group)
  }
  const importedVoteCounts = new Map<string, number>()
  const duplicateGroupPetitionIds = new Set<string>()
  const usedDuplicateVoteIds = new Map<string, Set<string>>()
  for (const group of votesBySigner.values()) {
    const petitionId = group[0]?.vote.petitionId as string
    let retained = group
    if (group.length > 1) {
      duplicateGroupPetitionIds.add(petitionId)
      const selection = duplicateSelections.get(petitionId)
      const retainedIds = new Set(selection?.retainedVoteIds ?? [])
      const selected = group.filter(({ vote }) => retainedIds.has(vote.id))
      const valid =
        selected.length === 1 &&
        group.some(({ vote }) => retainedIds.has(vote.id))
      issues.add(identity('petition', petitionId), {
        severity: valid ? 'warning' : 'blocker',
        code: 'duplicate-vote',
        path: 'votes',
        message: valid
          ? 'Duplicate legacy Votes use an explicit reviewed selection'
          : 'Duplicate legacy Votes lack one reviewed authoritative row',
      })
      retained = valid ? selected : group.slice(0, 1)
      if (valid) {
        const used = usedDuplicateVoteIds.get(petitionId) ?? new Set<string>()
        used.add(selected[0]?.vote.id as string)
        usedDuplicateVoteIds.set(petitionId, used)
      }
    }
    for (const candidate of retained) {
      const petitionTargetId = petitionTargets.get(
        candidate.vote.petitionId,
      ) as string
      records.push({
        identity: targetIdentity('petition-vote', candidate.vote.id),
        value: {
          kind: 'vote',
          petitionId: petitionTargetId,
          actor: candidate.actor,
          signedAt: candidate.vote.createdAt,
          consentVersion: null,
          imported: true,
        },
      })
      importedVoteCounts.set(
        candidate.vote.petitionId,
        (importedVoteCounts.get(candidate.vote.petitionId) ?? 0) + 1,
      )
    }
  }
  for (const [petitionId, selection] of duplicateSelections) {
    const selected = new Set(selection.retainedVoteIds)
    const used = usedDuplicateVoteIds.get(petitionId) ?? new Set<string>()
    if (
      !duplicateGroupPetitionIds.has(petitionId) ||
      selected.size !== selection.retainedVoteIds.length ||
      selected.size !== used.size ||
      [...selected].some((voteId) => !used.has(voteId))
    ) {
      throw new PetitionsImportError(
        'PETITIONS_DECISION_TARGET_INVALID',
        'Petitions reviewed decisions reference an inapplicable source row',
      )
    }
  }
  for (const petition of source.records.petitions) {
    const importedCount = importedVoteCounts.get(petition.id) ?? 0
    if (petition.votesCount !== null && petition.votesCount !== importedCount) {
      issues.add(identity('petition', petition.id), {
        severity: 'warning',
        code: 'cached-vote-count-mismatch',
        path: 'votesCount',
        message: 'Cached legacy Vote count differs from authoritative rows',
      })
    }
  }
  const referencedAttachmentIds = new Set(
    source.records.petitions.flatMap((petition) => [
      ...petition.galleryAttachmentIds,
      ...petition.attachmentIds,
      ...petition.responseAttachmentIds,
    ]),
  )
  for (const attachment of source.records.attachments) {
    if (!referencedAttachmentIds.has(attachment.id)) {
      issues.add(identity('attachment', attachment.id), {
        severity: 'warning',
        code: 'orphan-source-row',
        path: 'petitionRelation',
        message: 'Legacy Attachment is not connected to a Petition',
      })
    }
  }
  for (const file of source.records.files) {
    if (!plannedFileIds.has(file.id)) {
      issues.add(identity('file', file.id), {
        severity: 'warning',
        code: 'orphan-source-row',
        path: 'petitionRelation',
        message: 'Legacy File is not connected to a Petition',
      })
    }
  }
  const maximumNumber = Math.max(
    0,
    ...source.records.petitions.map(({ no }) => no ?? 0),
  )
  records.push({
    identity: targetIdentity('petition-state', 'singleton'),
    value: { kind: 'state', numberSequence: maximumNumber },
  })

  const counts = Object.fromEntries(
    [
      'settings',
      'state',
      'help',
      'category',
      'reception-point',
      'reception-schedule',
      'reception-contact',
      'stored-object',
      'petition',
      'file',
      'vote',
      'lifecycle-event',
    ].map((kind) => [
      kind,
      records.filter(({ value }) => value.kind === kind).length,
    ]),
  ) as Readonly<Record<PetitionsMigrationValue['kind'], number>>
  const publicPetitions = source.records.petitions.filter(({ status }) =>
    [
      'COLLECTING_SIGNATURES',
      'NOT_ENOUGH_SIGNATURES',
      'ON_APPROVAL',
      'ANSWERED',
    ].includes(status ?? ''),
  )
  const legacyRedirects = source.records.petitions.map((petition) => ({
    id: targetIdFor(
      targetIdentity('platform-legacy-redirect', `Petition:${petition.id}`),
    ),
    municipalityId: source.manifest.municipalityId,
    featureKey: 'petitions' as const,
    fromPath: `/petitions/show/${encodeURIComponent(petition.id)}`,
    toPath: `/petitions/show/${petitionTargets.get(petition.id) as string}`,
    createdAt: petition.createdAt,
    updatedAt: petition.updatedAt,
  }))
  return {
    sourceVersion: source.manifest.sourceVersion,
    sourceAdapter: selected.adapter,
    featureEnabled: source.manifest.featureAssignment === 'active',
    records,
    objects,
    issues: issues.values,
    counts,
    sourceInventoryChecksum: checksumJson({
      sourceCounts: source.manifest.sourceCounts,
      recordsChecksum: source.manifest.recordsChecksum,
      objectsChecksum: source.manifest.objectsChecksum,
    }),
    routes: [
      '/petitions',
      ...publicPetitions.map(
        ({ id }) => `/petitions/show/${petitionTargets.get(id) as string}`,
      ),
    ].sort(),
    legacyRedirects,
  }
}
