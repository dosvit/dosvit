import { communityStructurePublicUnitPath } from '@dosvit/community-structure/definition'
import type {
  PetitionAdminDetail,
  PetitionCategory,
  PetitionLifecycle,
  PetitionReceptionPoint,
  PetitionResponsibleWrite,
  PetitionSummary,
} from '@dosvit/contracts/petitions'
import { isNewsCardPublicAt } from '@dosvit/news/server'
import {
  type PrivateExportColumn,
  type PrivateExportDownload,
  PrivateExportError,
  type PrivateExportRow,
  type PrivateExportWriter,
} from '@dosvit/private-exports'
import type {
  PetitionAdminListInput,
  PetitionAuditAction,
  PetitionAuditEvent,
  PetitionFileLinkRecord,
  PetitionHelp,
  PetitionNotificationDelivery,
  PetitionOutboxIntent,
  PetitionPublicListInput,
  PetitionReceptionPointUpdate,
  PetitionReceptionPointWrite,
  PetitionRecord,
  PetitionSettingsRecord,
  PetitionStoredObjectRecord,
  PetitionsRepositorySeed,
  PreparedPetitionAnswer,
  PreparedPetitionContent,
  PreparedPetitionSettings,
} from './model'
import {
  addKyivCalendarDays,
  isPublicPetitionLifecycle,
  memberProfileEligible,
  objectValidForRole,
  type PetitionFileRole,
  signatureStateFor,
} from './petition-policy'
import {
  type PetitionProjectionData,
  projectActivePetitionCategory,
  projectPetitionAdmin,
  projectPetitionMine,
  projectPetitionMineSummary,
  projectPetitionPublic,
  projectPetitionSettings,
  projectPetitionSummary,
} from './petition-projections'
import type {
  InMemoryPetitionsRepository,
  PetitionsFailure,
  PetitionsMutation,
  PetitionsResult,
} from './repository'

type InMemoryOptions = {
  readonly generateId?: () => string
  readonly objectDownloadUrl?: (
    objectId: string,
    objectKey: string,
    expiresAt: Date,
  ) => string
  readonly privateExportWriter?: PrivateExportWriter
}

const petitionSignerExportColumns = [
  { key: 'displayName', header: 'Підписант', width: 30 },
  { key: 'email', header: 'Email', width: 30 },
  { key: 'phone', header: 'Телефон', width: 20 },
  { key: 'actorId', header: 'ID підписанта', width: 38 },
  { key: 'signedAt', header: 'Дата підпису', width: 24 },
  { key: 'consentVersion', header: 'Версія згоди', width: 20 },
  { key: 'imported', header: 'Імпортований', width: 16 },
] as const satisfies readonly PrivateExportColumn[]

const ok = <T>(value: T): PetitionsResult<T> => ({ kind: 'ok', value })
const failure = (kind: PetitionsFailure['kind']): PetitionsFailure => ({ kind })

const replaceAt = <T>(items: readonly T[], index: number, value: T): T[] =>
  items.map((item, currentIndex) => (currentIndex === index ? value : item))

const comparePosition = (
  left: { readonly position: number },
  right: { readonly position: number },
): number => left.position - right.position

const pageOf = <T>(items: readonly T[], page: number, pageSize: number) => ({
  items: items.slice((page - 1) * pageSize, page * pageSize),
  page,
  pageSize,
  total: items.length,
})

const timestampsInRange = (
  createdAt: string,
  from: string | null | undefined,
  to: string | null | undefined,
): boolean => {
  const timestamp = Date.parse(createdAt)
  if (from && timestamp < Date.parse(from)) return false
  if (to && timestamp > Date.parse(to)) return false
  return true
}

const publicSort = (
  items: PetitionSummary[],
  sort: PetitionPublicListInput['sort'],
): PetitionSummary[] => {
  const direction = sort ?? 'published-desc'
  return items.sort((left, right) => {
    switch (direction) {
      case 'published-desc':
        return Date.parse(right.publishedAt) - Date.parse(left.publishedAt)
      case 'published-asc':
        return Date.parse(left.publishedAt) - Date.parse(right.publishedAt)
      case 'signatures-desc':
        return right.signatureCount - left.signatureCount
      case 'deadline-asc':
        return (
          Date.parse(left.signatureDeadlineAt) -
          Date.parse(right.signatureDeadlineAt)
        )
    }
    return 0
  })
}

const adminSort = (
  items: PetitionAdminDetail[],
  sort: PetitionAdminListInput['sort'],
): PetitionAdminDetail[] => {
  const direction = sort ?? 'created-desc'
  return items.sort((left, right) => {
    switch (direction) {
      case 'created-desc':
        return Date.parse(right.createdAt) - Date.parse(left.createdAt)
      case 'created-asc':
        return Date.parse(left.createdAt) - Date.parse(right.createdAt)
      case 'published-desc':
        return (
          Date.parse(right.publishedAt ?? '') -
          Date.parse(left.publishedAt ?? '')
        )
      case 'signatures-desc':
        return right.signatureCount - left.signatureCount
      case 'deadline-asc':
        return (
          Date.parse(left.signatureDeadlineAt ?? '') -
          Date.parse(right.signatureDeadlineAt ?? '')
        )
      case 'number-asc':
        return left.number - right.number
      case 'number-desc':
        return right.number - left.number
    }
    return 0
  })
}

const visibleText = (value: string): boolean =>
  value
    .replace(/<[^>]+>/gu, '')
    .replaceAll('&nbsp;', '')
    .trim().length > 0

const actorSnapshot = (mutation: PetitionsMutation) => ({
  actorId: mutation.actor.actorId,
  displayName: mutation.actor.displayName,
  email: mutation.actor.email,
  phone: mutation.actor.phone,
})

const lifecycleEvent = (
  id: string,
  from: PetitionLifecycle | null,
  to: PetitionLifecycle,
  mutation: PetitionsMutation,
  reason: string | null,
) => ({
  id,
  from,
  to,
  actor: actorSnapshot(mutation),
  reason,
  imported: false,
  createdAt: mutation.occurredAt.toISOString(),
})

export const createInMemoryPetitionsRepository = (
  seed: PetitionsRepositorySeed,
  options: InMemoryOptions = {},
): InMemoryPetitionsRepository => {
  const generateId = options.generateId ?? (() => crypto.randomUUID())
  const municipalityId = seed.municipalityId
  let numberSequence = seed.numberSequence
  let settings: PetitionSettingsRecord = structuredClone(seed.settings)
  let help: PetitionHelp = structuredClone(seed.help)
  let categories: PetitionCategory[] = seed.categories.map((item) =>
    structuredClone(item),
  )
  let receptionPoints: PetitionReceptionPoint[] = seed.receptionPoints.map(
    (item) => ({
      ...structuredClone(item),
      schedules: item.schedules
        .map((schedule) => structuredClone(schedule))
        .sort(comparePosition),
      contacts: item.contacts
        .map((contact) => structuredClone(contact))
        .sort(comparePosition),
    }),
  )
  let petitions: PetitionRecord[] = seed.petitions.map((item) =>
    structuredClone(item),
  )
  const members = seed.members.map((item) => structuredClone(item))
  const storedObjects = seed.storedObjects.map((item) => structuredClone(item))
  const units = seed.communityStructureUnits.map((item) =>
    structuredClone(item),
  )
  const enterprises = seed.enterprises.map((item) => structuredClone(item))
  const news = seed.news.map((item) => structuredClone(item))
  const documents = seed.documents.map((item) => structuredClone(item))
  let notifications: PetitionNotificationDelivery[] = seed.notifications.map(
    (item) => structuredClone(item),
  )
  const auditEvents: PetitionAuditEvent[] = (seed.auditEvents ?? []).map(
    (item) => structuredClone(item),
  )
  const outboxIntents: PetitionOutboxIntent[] = (seed.outboxIntents ?? []).map(
    (item) => structuredClone(item),
  )

  const projectionData = (): PetitionProjectionData => ({
    categories,
    communityStructureUnits: units,
    enterprises,
  })

  const ensureMunicipality = (mutation: PetitionsMutation): boolean =>
    mutation.actor.municipalityId === municipalityId

  const findPetition = (id: string): PetitionRecord | undefined =>
    petitions.find((petition) => petition.id === id)

  const replacePetition = (record: PetitionRecord): void => {
    const index = petitions.findIndex(({ id }) => id === record.id)
    if (index < 0) throw new Error(`Petition ${record.id} disappeared.`)
    petitions = replaceAt(petitions, index, record)
  }

  const writeAudit = (
    action: PetitionAuditAction,
    target: PetitionAuditEvent['target'],
    mutation: PetitionsMutation,
    details: Partial<PetitionAuditEvent['details']> = {},
  ): void => {
    auditEvents.push({
      id: generateId(),
      featureKey: 'petitions',
      action,
      actor: {
        id: mutation.actor.actorId,
        municipalityId,
        subject: mutation.actor.subject,
        organizationId: mutation.actor.organizationId,
      },
      requestId: mutation.requestId,
      target,
      details: {
        previousRevision: null,
        revision: null,
        fromLifecycle: null,
        toLifecycle: null,
        representedActorId: null,
        consentVersion: null,
        format: null,
        rowCount: null,
        ...details,
      },
      occurredAt: mutation.occurredAt.toISOString(),
    })
  }

  const enqueueNotification = (
    petitionId: string,
    templateKey: string,
    recipientActorId: string | null,
    lifecycleEventId: string | null,
    mutation: PetitionsMutation,
  ): void => {
    const now = mutation.occurredAt.toISOString()
    outboxIntents.push({
      id: generateId(),
      petitionId,
      kind: 'notification',
      templateKey,
      recipientActorId,
      lifecycleEventId,
      availableAt: now,
      processedAt: null,
      createdAt: now,
    })
    notifications.push({
      id: generateId(),
      petitionId,
      templateKey,
      state: 'pending',
      attemptCount: 0,
      nextAttemptAt: now,
      deliveredAt: null,
      lastErrorCode: null,
      createdAt: now,
      updatedAt: now,
    })
  }

  const enqueueDeadline = (
    petitionId: string,
    lifecycleEventId: string,
    deadlineAt: string,
    mutation: PetitionsMutation,
  ): void => {
    outboxIntents.push({
      id: generateId(),
      petitionId,
      kind: 'deadline-evaluation',
      templateKey: 'petition-deadline-evaluation',
      recipientActorId: null,
      lifecycleEventId,
      availableAt: deadlineAt,
      processedAt: null,
      createdAt: mutation.occurredAt.toISOString(),
    })
  }

  const objectById = (id: string): PetitionStoredObjectRecord | undefined =>
    storedObjects.find((object) => object.id === id)

  const buildFileLinks = (
    content: PreparedPetitionContent,
    existing: readonly PetitionFileLinkRecord[],
  ): PetitionsResult<readonly PetitionFileLinkRecord[]> => {
    const requests: {
      readonly objectId: string
      readonly role: PetitionFileRole
      readonly title: string | null
      readonly position: number
    }[] = [
      ...(content.coverObjectId
        ? [
            {
              objectId: content.coverObjectId,
              role: 'cover' as const,
              title: null,
              position: 0,
            },
          ]
        : []),
      ...content.gallery.map((item) => ({ ...item, role: 'gallery' as const })),
      ...content.documents.map((item) => ({
        ...item,
        role: 'document' as const,
      })),
    ]
    const galleryPositions = content.gallery.map(({ position }) => position)
    const documentPositions = content.documents.map(({ position }) => position)
    if (
      requests.length > 5 ||
      new Set(requests.map(({ objectId }) => objectId)).size !==
        requests.length ||
      new Set(galleryPositions).size !== galleryPositions.length ||
      new Set(documentPositions).size !== documentPositions.length
    ) {
      return failure('file-invalid')
    }
    for (const request of requests) {
      const object = objectById(request.objectId)
      if (!objectValidForRole(object, municipalityId, request.role)) {
        return failure('file-invalid')
      }
    }
    const links = requests.map((request) => {
      const object = objectById(request.objectId)
      if (!object) throw new Error('Validated stored object disappeared.')
      const retained = existing.find(
        (file) =>
          file.objectId === request.objectId && file.role === request.role,
      )
      return {
        relationId: retained?.relationId ?? generateId(),
        objectId: object.id,
        role: request.role,
        title: request.title,
        position: request.position,
        originalName: object.originalName,
        mediaType: object.mediaType,
        byteSize: object.byteSize,
      }
    })
    return ok(links)
  }

  const buildResponseLinks = (
    input: PreparedPetitionAnswer,
    existing: readonly PetitionFileLinkRecord[],
  ): PetitionsResult<readonly PetitionFileLinkRecord[]> => {
    const objectIds = input.responseAttachments.map(({ objectId }) => objectId)
    const positions = input.responseAttachments.map(({ position }) => position)
    if (
      objectIds.length > 5 ||
      new Set(objectIds).size !== objectIds.length ||
      new Set(positions).size !== positions.length
    ) {
      return failure('file-invalid')
    }
    for (const objectId of objectIds) {
      const object = objectById(objectId)
      if (!objectValidForRole(object, municipalityId, 'response')) {
        return failure('file-invalid')
      }
    }
    return ok(
      input.responseAttachments.map((item) => {
        const object = objectById(item.objectId)
        if (!object) throw new Error('Validated response object disappeared.')
        const retained = existing.find(
          (file) => file.objectId === object.id && file.role === 'response',
        )
        return {
          relationId: retained?.relationId ?? generateId(),
          objectId: object.id,
          role: 'response',
          title: item.title,
          position: item.position,
          originalName: object.originalName,
          mediaType: object.mediaType,
          byteSize: object.byteSize,
        }
      }),
    )
  }

  const resolveResponsible = (
    input: PetitionResponsibleWrite,
  ): PetitionsResult<PetitionRecord['responsible']> => {
    if (input.kind === 'community-structure-unit') {
      const unit = units.find(({ id }) => id === input.id)
      if (!unit) return failure('reference-not-found')
      return ok({
        kind: input.kind,
        referenceId: unit.id,
        title: unit.label,
        publicPath: communityStructurePublicUnitPath(unit.slug),
        isHistorical: false,
      })
    }
    const enterprise = enterprises.find(({ id }) => id === input.id)
    if (enterprise?.status !== 'active') {
      return failure('reference-not-found')
    }
    return ok({
      kind: input.kind,
      referenceId: enterprise.id,
      title: enterprise.title,
      publicPath: enterprise.publicPath,
      isHistorical: false,
    })
  }

  const transition = (
    record: PetitionRecord,
    target: PetitionLifecycle,
    mutation: PetitionsMutation,
    reason: string | null,
  ): { readonly record: PetitionRecord; readonly eventId: string } => {
    const eventId = generateId()
    const event = lifecycleEvent(
      eventId,
      record.lifecycle,
      target,
      mutation,
      reason,
    )
    return {
      record: {
        ...record,
        lifecycle: target,
        history: [...record.history, event],
        revision: record.revision + 1,
        updatedAt: mutation.occurredAt.toISOString(),
      },
      eventId,
    }
  }

  const createPetition = (
    authorActorId: string,
    source: PetitionRecord['source'],
    input: PreparedPetitionContent,
    mutation: PetitionsMutation,
  ): PetitionsResult<PetitionRecord> => {
    if (!ensureMunicipality(mutation)) return failure('forbidden')
    const memberProfile = members.find(
      ({ actor }) => actor.actorId === authorActorId,
    )
    if (!memberProfile || !memberProfileEligible(memberProfile, settings)) {
      return failure('profile-ineligible')
    }
    const category = categories.find(({ id }) => id === input.categoryId)
    if (!category) return failure('reference-not-found')
    if (!category.isActive) return failure('inactive-category')
    if (!input.bodyText) return failure('body-empty')
    const fileResult = buildFileLinks(input, [])
    if (fileResult.kind !== 'ok') return fileResult
    const author =
      source === 'citizen'
        ? actorSnapshot(mutation)
        : structuredClone(memberProfile.actor)
    const submittedBy = actorSnapshot(mutation)
    const id = generateId()
    const eventId = generateId()
    numberSequence += 1
    const createdAt = mutation.occurredAt.toISOString()
    const record: PetitionRecord = {
      id,
      number: numberSequence,
      source,
      lifecycle: 'pending-moderation',
      categoryId: category.id,
      title: input.title,
      author,
      submittedBy,
      body: structuredClone(input.body),
      bodyHtml: input.bodyHtml,
      bodyText: input.bodyText,
      response: null,
      responseHtml: null,
      responseText: null,
      responsible: null,
      files: fileResult.value,
      votes: [],
      history: [
        lifecycleEvent(eventId, null, 'pending-moderation', mutation, null),
      ],
      requiredSignatureCount: settings.requiredSignatureCount,
      signatureDurationDays: settings.signatureDurationDays,
      publishedAt: null,
      signatureDeadlineAt: null,
      answeredAt: null,
      revision: 0,
      createdAt,
      updatedAt: createdAt,
    }
    petitions = [...petitions, record]
    writeAudit('petitions.created', { type: 'petition', id }, mutation, {
      revision: 0,
      toLifecycle: 'pending-moderation',
      representedActorId: source === 'admin' ? authorActorId : null,
    })
    enqueueNotification(
      id,
      'petition-submitted',
      source === 'admin' ? authorActorId : null,
      eventId,
      mutation,
    )
    return ok(record)
  }

  const publicMatches = (
    summary: PetitionSummary,
    record: PetitionRecord,
    input: PetitionPublicListInput,
  ): boolean => {
    const query = (input.query ?? '').toLocaleLowerCase('uk-UA')
    if (
      query &&
      !`${summary.number} ${summary.title} ${record.bodyText}`
        .toLocaleLowerCase('uk-UA')
        .includes(query)
    ) {
      return false
    }
    if (
      input.categoryIds?.length &&
      !input.categoryIds.includes(record.categoryId)
    ) {
      return false
    }
    if (
      input.responsibleIds?.length &&
      (!record.responsible ||
        !input.responsibleIds.includes(record.responsible.referenceId))
    ) {
      return false
    }
    if (
      input.lifecycles?.length &&
      !input.lifecycles.includes(summary.lifecycle)
    ) {
      return false
    }
    if (
      input.signatureCountMin !== null &&
      input.signatureCountMin !== undefined &&
      summary.signatureCount < input.signatureCountMin
    ) {
      return false
    }
    if (
      input.signatureCountMax !== null &&
      input.signatureCountMax !== undefined &&
      summary.signatureCount > input.signatureCountMax
    ) {
      return false
    }
    return timestampsInRange(
      record.createdAt,
      input.createdFrom,
      input.createdTo,
    )
  }

  const adminMatches = (
    record: PetitionRecord,
    input: PetitionAdminListInput,
  ): boolean => {
    const query = (input.query ?? '').toLocaleLowerCase('uk-UA')
    if (
      query &&
      !`${record.number} ${record.title} ${record.bodyText}`
        .toLocaleLowerCase('uk-UA')
        .includes(query)
    ) {
      return false
    }
    if (
      input.categoryIds?.length &&
      !input.categoryIds.includes(record.categoryId)
    ) {
      return false
    }
    if (
      input.responsibleIds?.length &&
      (!record.responsible ||
        !input.responsibleIds.includes(record.responsible.referenceId))
    ) {
      return false
    }
    if (
      input.lifecycles?.length &&
      !input.lifecycles.includes(record.lifecycle)
    ) {
      return false
    }
    if (input.sources?.length && !input.sources.includes(record.source))
      return false
    if (
      input.signatureCountMin !== null &&
      input.signatureCountMin !== undefined &&
      record.votes.length < input.signatureCountMin
    ) {
      return false
    }
    if (
      input.signatureCountMax !== null &&
      input.signatureCountMax !== undefined &&
      record.votes.length > input.signatureCountMax
    ) {
      return false
    }
    return timestampsInRange(
      record.createdAt,
      input.createdFrom,
      input.createdTo,
    )
  }

  const findFile = (relationId: string) => {
    for (const petition of petitions) {
      const file = petition.files.find(
        (candidate) => candidate.relationId === relationId,
      )
      if (file) return { petition, file }
    }
    return null
  }

  const downloadFor = (relationId: string, now: Date) => {
    const found = findFile(relationId)
    if (!found) return null
    const object = objectById(found.file.objectId)
    if (!objectValidForRole(object, municipalityId, found.file.role))
      return null
    const expiresAt = new Date(now.getTime() + 15 * 60_000)
    return {
      petition: found.petition,
      download: {
        url:
          options.objectDownloadUrl?.(object.id, object.objectKey, expiresAt) ??
          `https://objects.example.test/${encodeURIComponent(municipalityId)}/${encodeURIComponent(object.objectKey)}?expires=${encodeURIComponent(expiresAt.toISOString())}`,
        filename: object.originalName,
        mediaType: object.mediaType,
        expiresAt: expiresAt.toISOString(),
      },
    }
  }

  const receptionNestedIdsValid = (
    input: PetitionReceptionPointWrite | PetitionReceptionPointUpdate,
    current: PetitionReceptionPoint | null,
  ): boolean => {
    const currentScheduleIds = new Set(
      current?.schedules.map(({ id }) => id) ?? [],
    )
    const currentContactIds = new Set(
      current?.contacts.map(({ id }) => id) ?? [],
    )
    const suppliedScheduleIds = input.schedules.flatMap(({ id }) =>
      id ? [id] : [],
    )
    const suppliedContactIds = input.contacts.flatMap(({ id }) =>
      id ? [id] : [],
    )
    const suppliedIds = [...suppliedScheduleIds, ...suppliedContactIds]
    const schedulePositions = input.schedules.map(({ position }) => position)
    const contactPositions = input.contacts.map(({ position }) => position)
    if (
      new Set(suppliedIds).size !== suppliedIds.length ||
      new Set(schedulePositions).size !== schedulePositions.length ||
      new Set(contactPositions).size !== contactPositions.length
    ) {
      return false
    }
    if (current) {
      if (suppliedScheduleIds.some((id) => !currentScheduleIds.has(id))) {
        return false
      }
      if (suppliedContactIds.some((id) => !currentContactIds.has(id))) {
        return false
      }
    }
    const otherPoints = receptionPoints.filter(({ id }) => id !== current?.id)
    const usedIds = new Set(
      otherPoints.flatMap((point) => [
        ...point.schedules.map(({ id }) => id),
        ...point.contacts.map(({ id }) => id),
      ]),
    )
    return !suppliedIds.some((id) => usedIds.has(id))
  }

  const materializeReceptionPoint = (
    id: string,
    input: PetitionReceptionPointWrite | PetitionReceptionPointUpdate,
    current: PetitionReceptionPoint | null,
    mutation: PetitionsMutation,
  ): PetitionsResult<PetitionReceptionPoint> => {
    if (!receptionNestedIdsValid(input, current)) {
      return failure('nested-id-conflict')
    }
    const now = mutation.occurredAt.toISOString()
    return ok({
      id,
      name: input.name,
      address: structuredClone(input.address),
      schedules: input.schedules
        .map((schedule) => ({
          id: schedule.id ?? generateId(),
          displayDays: schedule.displayDays,
          displayTime: schedule.displayTime,
          normalizedDay: schedule.normalizedDay,
          startsAt: schedule.startsAt,
          endsAt: schedule.endsAt,
          position: schedule.position,
        }))
        .sort(comparePosition),
      contacts: input.contacts
        .map((contact) => ({
          id: contact.id ?? generateId(),
          kind: contact.kind,
          value: contact.value,
          position: contact.position,
        }))
        .sort(comparePosition),
      isActive: current?.isActive ?? true,
      position: input.position,
      revision: (current?.revision ?? -1) + 1,
      createdAt: current?.createdAt ?? now,
      updatedAt: now,
    })
  }

  const settingsReferencesExist = (
    input: PreparedPetitionSettings,
  ): boolean => {
    const newsIds = new Set(input.relatedNewsIds)
    const documentIds = new Set(input.relatedDocumentIds)
    return (
      newsIds.size === input.relatedNewsIds.length &&
      documentIds.size === input.relatedDocumentIds.length &&
      input.relatedNewsIds.every((id) => news.some((item) => item.id === id)) &&
      input.relatedDocumentIds.every((id) =>
        documents.some((item) => item.id === id),
      )
    )
  }

  const countBy = (
    values: readonly { readonly key: string; readonly label: string }[],
  ) => {
    const counts = new Map<string, { label: string; count: number }>()
    for (const value of values) {
      const current = counts.get(value.key)
      counts.set(value.key, {
        label: value.label,
        count: (current?.count ?? 0) + 1,
      })
    }
    return [...counts.entries()]
      .map(([key, value]) => ({ key, label: value.label, count: value.count }))
      .sort((left, right) => left.label.localeCompare(right.label, 'uk-UA'))
  }

  const repository: InMemoryPetitionsRepository = {
    municipalityId,

    async listActiveCategories() {
      return categories
        .slice()
        .sort(comparePosition)
        .flatMap((category) => {
          const projected = projectActivePetitionCategory(category)
          return projected ? [projected] : []
        })
    },

    async overview(now) {
      const summaries = petitions.flatMap((record) => {
        const summary = projectPetitionSummary(record, projectionData())
        return summary ? [summary] : []
      })
      const projectedSettings = projectPetitionSettings(
        settings,
        news.filter((article) => isNewsCardPublicAt(article, now)),
        documents,
      )
      return {
        help: visibleText(help.contentHtml) ? structuredClone(help) : null,
        consent: {
          contentHtml: settings.consent.contentHtml,
          version: settings.consent.version,
          effectiveAt: settings.consent.effectiveAt,
        },
        receptionPoints: receptionPoints
          .filter(({ isActive }) => isActive)
          .sort(comparePosition)
          .map((item) => structuredClone(item)),
        recent: publicSort(summaries, 'published-desc').slice(0, 4),
        relatedNews: projectedSettings.relatedNews.slice(0, 24),
        relatedDocuments: projectedSettings.relatedDocuments.slice(0, 24),
        statistics: {
          publicPetitions: summaries.length,
          supportedPetitions: summaries.filter(({ lifecycle }) =>
            ['awaiting-response', 'answered'].includes(lifecycle),
          ).length,
          answeredPetitions: summaries.filter(
            ({ lifecycle }) => lifecycle === 'answered',
          ).length,
          signatures: petitions
            .filter(({ lifecycle }) => isPublicPetitionLifecycle(lifecycle))
            .reduce((count, petition) => count + petition.votes.length, 0),
        },
      }
    },

    async listPublic(input) {
      const items = petitions.flatMap((record) => {
        const summary = projectPetitionSummary(record, projectionData())
        return summary && publicMatches(summary, record, input) ? [summary] : []
      })
      return pageOf(
        publicSort(items, input.sort),
        input.page ?? 1,
        input.pageSize ?? 24,
      )
    },

    async findPublic(id) {
      const record = findPetition(id)
      if (!record) return null
      return projectPetitionPublic(record, petitions, projectionData())
    },

    async getPublicHelp() {
      return visibleText(help.contentHtml) ? structuredClone(help) : null
    },

    async listMine(actorId, input) {
      const items = petitions
        .filter(
          (record) =>
            record.author.actorId === actorId &&
            (!input.lifecycles?.length ||
              input.lifecycles.includes(record.lifecycle)),
        )
        .map((record) => projectPetitionMineSummary(record, projectionData()))
      return pageOf(items, input.page ?? 1, input.pageSize ?? 20)
    },

    async listSigned(actorId, input) {
      const items = petitions
        .filter(
          (record) =>
            record.votes.some((vote) => vote.actor.actorId === actorId) &&
            (!input.lifecycles?.length ||
              input.lifecycles.includes(record.lifecycle)),
        )
        .flatMap((record) => {
          const summary = projectPetitionSummary(record, projectionData())
          return summary ? [summary] : []
        })
      return pageOf(items, input.page ?? 1, input.pageSize ?? 20)
    },

    async findMine(actorId, id) {
      const record = findPetition(id)
      if (!record) return failure('not-found')
      if (record.author.actorId !== actorId) return failure('forbidden')
      return ok(projectPetitionMine(record, projectionData()))
    },

    async createMine(input, mutation) {
      const result = createPetition(
        mutation.actor.actorId,
        'citizen',
        input,
        mutation,
      )
      return result.kind === 'ok'
        ? ok(projectPetitionMine(result.value, projectionData()))
        : result
    },

    async createForMember(memberProfileId, input, mutation) {
      const profile = members.find(
        (member) => member.profileId === memberProfileId,
      )
      if (!profile) return failure('profile-ineligible')
      const result = createPetition(
        profile.actor.actorId,
        'admin',
        input,
        mutation,
      )
      return result.kind === 'ok'
        ? ok(projectPetitionAdmin(result.value, projectionData()))
        : result
    },

    async signatureState(petitionId, actorId, now) {
      const petition = findPetition(petitionId)
      if (!petition || !projectPetitionSummary(petition, projectionData())) {
        return failure('not-found')
      }
      const profile = members.find(({ actor }) => actor.actorId === actorId)
      return ok(
        signatureStateFor({ petition, actorId, profile, settings, now }),
      )
    },

    async sign(petitionId, consentVersion, mutation) {
      if (!ensureMunicipality(mutation)) return failure('forbidden')
      const petition = findPetition(petitionId)
      if (!petition || !projectPetitionSummary(petition, projectionData())) {
        return failure('not-found')
      }
      const profile = members.find(
        ({ actor }) => actor.actorId === mutation.actor.actorId,
      )
      const state = signatureStateFor({
        petition,
        actorId: mutation.actor.actorId,
        profile,
        settings,
        now: mutation.occurredAt,
      })
      if (!state.canSign) {
        switch (state.reason) {
          case 'already-signed':
            return failure('already-signed')
          case 'author':
            return failure('author-cannot-sign')
          case 'ineligible':
            return failure('profile-ineligible')
          case 'deadline-passed':
            return failure('deadline-passed')
          default:
            return failure('invalid-state')
        }
      }
      if (
        consentVersion !== settings.consent.version ||
        mutation.occurredAt.getTime() < Date.parse(settings.consent.effectiveAt)
      ) {
        return failure('consent-conflict')
      }
      const signedAt = mutation.occurredAt.toISOString()
      const updated: PetitionRecord = {
        ...petition,
        votes: [
          ...petition.votes,
          {
            actor: actorSnapshot(mutation),
            signedAt,
            consentVersion,
            imported: false,
          },
        ],
      }
      replacePetition(updated)
      writeAudit(
        'petitions.signed',
        { type: 'petition', id: petition.id },
        mutation,
        {
          previousRevision: petition.revision,
          revision: petition.revision,
          consentVersion,
        },
      )
      return ok({
        petitionId,
        signedAt,
        signatureCount: updated.votes.length,
        state: signatureStateFor({
          petition: updated,
          actorId: mutation.actor.actorId,
          profile,
          settings,
          now: mutation.occurredAt,
        }),
      })
    },

    async adminReferences() {
      return {
        categories: categories
          .slice()
          .sort(comparePosition)
          .map((item) => structuredClone(item)),
        communityStructureUnits: units.map((item) => structuredClone(item)),
        enterprises: enterprises.map((item) => structuredClone(item)),
        news: news.map((item) => structuredClone(item)),
        documents: documents.map((item) => structuredClone(item)),
      }
    },

    async listAdmin(input) {
      const items = petitions
        .filter((record) => adminMatches(record, input))
        .map((record) => projectPetitionAdmin(record, projectionData()))
      return pageOf(
        adminSort(items, input.sort),
        input.page ?? 1,
        input.pageSize ?? 50,
      )
    },

    async findAdmin(id) {
      const record = findPetition(id)
      return record ? projectPetitionAdmin(record, projectionData()) : null
    },

    async updateContent(id, expectedRevision, input, mutation) {
      if (!ensureMunicipality(mutation)) return failure('forbidden')
      const record = findPetition(id)
      if (!record) return failure('not-found')
      if (record.revision !== expectedRevision) {
        return failure('revision-conflict')
      }
      if (record.lifecycle !== 'pending-moderation') {
        return failure('invalid-state')
      }
      const category = categories.find(({ id }) => id === input.categoryId)
      if (!category) return failure('reference-not-found')
      if (!category.isActive) return failure('inactive-category')
      if (!input.bodyText) return failure('body-empty')
      const contentFiles = record.files.filter(
        ({ role }) => role !== 'response',
      )
      const responseFiles = record.files.filter(
        ({ role }) => role === 'response',
      )
      const fileResult = buildFileLinks(input, contentFiles)
      if (fileResult.kind !== 'ok') return fileResult
      const updated: PetitionRecord = {
        ...record,
        title: input.title,
        categoryId: input.categoryId,
        body: structuredClone(input.body),
        bodyHtml: input.bodyHtml,
        bodyText: input.bodyText,
        files: [...fileResult.value, ...responseFiles],
        revision: record.revision + 1,
        updatedAt: mutation.occurredAt.toISOString(),
      }
      replacePetition(updated)
      writeAudit(
        'petitions.content-updated',
        { type: 'petition', id },
        mutation,
        {
          previousRevision: record.revision,
          revision: updated.revision,
          fromLifecycle: record.lifecycle,
          toLifecycle: updated.lifecycle,
        },
      )
      return ok(projectPetitionAdmin(updated, projectionData()))
    },

    async publish(id, expectedRevision, mutation) {
      if (!ensureMunicipality(mutation)) return failure('forbidden')
      const record = findPetition(id)
      if (!record) return failure('not-found')
      if (record.revision !== expectedRevision) {
        return failure('revision-conflict')
      }
      if (record.lifecycle !== 'pending-moderation') {
        return failure('invalid-state')
      }
      const category = categories.find(({ id }) => id === record.categoryId)
      if (!category) return failure('reference-not-found')
      if (!category.isActive) return failure('inactive-category')
      if (!record.bodyText) return failure('body-empty')
      const publishedAt = mutation.occurredAt.toISOString()
      const deadlineAt = addKyivCalendarDays(
        mutation.occurredAt,
        settings.signatureDurationDays,
      ).toISOString()
      const base: PetitionRecord = {
        ...record,
        requiredSignatureCount: settings.requiredSignatureCount,
        signatureDurationDays: settings.signatureDurationDays,
        publishedAt,
        signatureDeadlineAt: deadlineAt,
      }
      const transitioned = transition(base, 'collecting', mutation, null)
      replacePetition(transitioned.record)
      writeAudit('petitions.published', { type: 'petition', id }, mutation, {
        previousRevision: record.revision,
        revision: transitioned.record.revision,
        fromLifecycle: record.lifecycle,
        toLifecycle: transitioned.record.lifecycle,
      })
      enqueueNotification(
        id,
        'petition-published',
        record.author.actorId,
        transitioned.eventId,
        mutation,
      )
      enqueueDeadline(id, transitioned.eventId, deadlineAt, mutation)
      return ok(projectPetitionAdmin(transitioned.record, projectionData()))
    },

    async reject(id, expectedRevision, reason, mutation) {
      if (!ensureMunicipality(mutation)) return failure('forbidden')
      const record = findPetition(id)
      if (!record) return failure('not-found')
      if (record.revision !== expectedRevision) {
        return failure('revision-conflict')
      }
      if (record.lifecycle !== 'pending-moderation' || !reason.trim()) {
        return failure('invalid-state')
      }
      const transitioned = transition(record, 'rejected', mutation, reason)
      replacePetition(transitioned.record)
      writeAudit('petitions.rejected', { type: 'petition', id }, mutation, {
        previousRevision: record.revision,
        revision: transitioned.record.revision,
        fromLifecycle: record.lifecycle,
        toLifecycle: transitioned.record.lifecycle,
      })
      enqueueNotification(
        id,
        'petition-rejected',
        record.author.actorId,
        transitioned.eventId,
        mutation,
      )
      return ok(projectPetitionAdmin(transitioned.record, projectionData()))
    },

    async completeCollection(id, expectedRevision, mutation) {
      if (!ensureMunicipality(mutation)) return failure('forbidden')
      const record = findPetition(id)
      if (!record) return failure('not-found')
      if (record.revision !== expectedRevision) {
        return failure('revision-conflict')
      }
      if (
        record.lifecycle !== 'collecting' ||
        record.signatureDeadlineAt === null
      ) {
        return failure('invalid-state')
      }
      if (
        mutation.occurredAt.getTime() < Date.parse(record.signatureDeadlineAt)
      ) {
        return failure('deadline-not-reached')
      }
      const supported = record.votes.length >= record.requiredSignatureCount
      const target = supported
        ? ('awaiting-response' as const)
        : ('insufficient-support' as const)
      const transitioned = transition(record, target, mutation, null)
      replacePetition(transitioned.record)
      writeAudit(
        'petitions.collection-completed',
        { type: 'petition', id },
        mutation,
        {
          previousRevision: record.revision,
          revision: transitioned.record.revision,
          fromLifecycle: record.lifecycle,
          toLifecycle: target,
        },
      )
      enqueueNotification(
        id,
        supported
          ? 'petition-awaiting-response'
          : 'petition-insufficient-support',
        supported ? null : record.author.actorId,
        transitioned.eventId,
        mutation,
      )
      return ok(projectPetitionAdmin(transitioned.record, projectionData()))
    },

    async answer(input, mutation) {
      if (!ensureMunicipality(mutation)) return failure('forbidden')
      const record = findPetition(input.id)
      if (!record) return failure('not-found')
      if (record.revision !== input.expectedRevision) {
        return failure('revision-conflict')
      }
      if (record.lifecycle !== 'awaiting-response' || !input.responseText) {
        return failure('invalid-state')
      }
      const responsibleResult = resolveResponsible(input.responsible)
      if (responsibleResult.kind !== 'ok') return responsibleResult
      const currentResponse = record.files.filter(
        ({ role }) => role === 'response',
      )
      const responseFiles = buildResponseLinks(input, currentResponse)
      if (responseFiles.kind !== 'ok') return responseFiles
      const contentFiles = record.files.filter(
        ({ role }) => role !== 'response',
      )
      const base: PetitionRecord = {
        ...record,
        response: structuredClone(input.response),
        responseHtml: input.responseHtml,
        responseText: input.responseText,
        responsible: responsibleResult.value,
        files: [...contentFiles, ...responseFiles.value],
        answeredAt: mutation.occurredAt.toISOString(),
      }
      const transitioned = transition(base, 'answered', mutation, null)
      replacePetition(transitioned.record)
      writeAudit(
        'petitions.answered',
        { type: 'petition', id: record.id },
        mutation,
        {
          previousRevision: record.revision,
          revision: transitioned.record.revision,
          fromLifecycle: record.lifecycle,
          toLifecycle: transitioned.record.lifecycle,
        },
      )
      enqueueNotification(
        record.id,
        'petition-answered',
        record.author.actorId,
        transitioned.eventId,
        mutation,
      )
      return ok(projectPetitionAdmin(transitioned.record, projectionData()))
    },

    async downloadPublic(relationId, now) {
      const found = downloadFor(relationId, now)
      if (!found || !isPublicPetitionLifecycle(found.petition.lifecycle)) {
        return null
      }
      return found.download
    },

    async downloadMine(actorId, relationId, now) {
      const found = downloadFor(relationId, now)
      if (!found) return failure('not-found')
      if (found.petition.author.actorId !== actorId) return failure('forbidden')
      return ok(found.download)
    },

    async downloadAdmin(relationId, now) {
      return downloadFor(relationId, now)?.download ?? null
    },

    async listCategories(includeInactive) {
      return categories
        .filter((category) => includeInactive || category.isActive)
        .sort(comparePosition)
        .map((item) => structuredClone(item))
    },

    async createCategory(input, mutation) {
      if (!ensureMunicipality(mutation)) return failure('forbidden')
      if (categories.some(({ code }) => code === input.code)) {
        return failure('dictionary-conflict')
      }
      const now = mutation.occurredAt.toISOString()
      const category: PetitionCategory = {
        id: generateId(),
        code: input.code,
        label: input.label,
        color: input.color,
        isActive: true,
        position: input.position,
        revision: 0,
        createdAt: now,
        updatedAt: now,
      }
      categories = [...categories, category]
      writeAudit(
        'petitions.category.created',
        { type: 'category', id: category.id },
        mutation,
        { revision: 0 },
      )
      return ok(structuredClone(category))
    },

    async updateCategory(input, mutation) {
      if (!ensureMunicipality(mutation)) return failure('forbidden')
      const index = categories.findIndex(({ id }) => id === input.id)
      const current = categories[index]
      if (!current) return failure('not-found')
      if (current.revision !== input.expectedRevision) {
        return failure('revision-conflict')
      }
      if (
        categories.some(
          ({ id, code }) => id !== current.id && code === input.code,
        )
      ) {
        return failure('dictionary-conflict')
      }
      const updated: PetitionCategory = {
        ...current,
        code: input.code,
        label: input.label,
        color: input.color,
        position: input.position,
        revision: current.revision + 1,
        updatedAt: mutation.occurredAt.toISOString(),
      }
      categories = replaceAt(categories, index, updated)
      writeAudit(
        'petitions.category.updated',
        { type: 'category', id: current.id },
        mutation,
        {
          previousRevision: current.revision,
          revision: updated.revision,
        },
      )
      return ok(structuredClone(updated))
    },

    async setCategoryActive(id, expectedRevision, active, mutation) {
      if (!ensureMunicipality(mutation)) return failure('forbidden')
      const index = categories.findIndex((category) => category.id === id)
      const current = categories[index]
      if (!current) return failure('not-found')
      if (current.revision !== expectedRevision) {
        return failure('revision-conflict')
      }
      if (current.isActive === active) return ok(structuredClone(current))
      const updated: PetitionCategory = {
        ...current,
        isActive: active,
        revision: current.revision + 1,
        updatedAt: mutation.occurredAt.toISOString(),
      }
      categories = replaceAt(categories, index, updated)
      writeAudit(
        active
          ? 'petitions.category.reactivated'
          : 'petitions.category.deactivated',
        { type: 'category', id },
        mutation,
        {
          previousRevision: current.revision,
          revision: updated.revision,
        },
      )
      return ok(structuredClone(updated))
    },

    async listReceptionPoints(includeInactive) {
      return receptionPoints
        .filter((point) => includeInactive || point.isActive)
        .sort(comparePosition)
        .map((item) => structuredClone(item))
    },

    async createReceptionPoint(input, mutation) {
      if (!ensureMunicipality(mutation)) return failure('forbidden')
      const id = generateId()
      const result = materializeReceptionPoint(id, input, null, mutation)
      if (result.kind !== 'ok') return result
      receptionPoints = [...receptionPoints, result.value]
      writeAudit(
        'petitions.reception-point.created',
        { type: 'reception-point', id },
        mutation,
        { revision: 0 },
      )
      return ok(structuredClone(result.value))
    },

    async updateReceptionPoint(input, mutation) {
      if (!ensureMunicipality(mutation)) return failure('forbidden')
      const index = receptionPoints.findIndex(({ id }) => id === input.id)
      const current = receptionPoints[index]
      if (!current) return failure('not-found')
      if (current.revision !== input.expectedRevision) {
        return failure('revision-conflict')
      }
      const result = materializeReceptionPoint(
        current.id,
        input,
        current,
        mutation,
      )
      if (result.kind !== 'ok') return result
      receptionPoints = replaceAt(receptionPoints, index, result.value)
      writeAudit(
        'petitions.reception-point.updated',
        { type: 'reception-point', id: current.id },
        mutation,
        {
          previousRevision: current.revision,
          revision: result.value.revision,
        },
      )
      return ok(structuredClone(result.value))
    },

    async setReceptionPointActive(id, expectedRevision, active, mutation) {
      if (!ensureMunicipality(mutation)) return failure('forbidden')
      const index = receptionPoints.findIndex((point) => point.id === id)
      const current = receptionPoints[index]
      if (!current) return failure('not-found')
      if (current.revision !== expectedRevision) {
        return failure('revision-conflict')
      }
      if (current.isActive === active) return ok(structuredClone(current))
      const updated: PetitionReceptionPoint = {
        ...current,
        isActive: active,
        revision: current.revision + 1,
        updatedAt: mutation.occurredAt.toISOString(),
      }
      receptionPoints = replaceAt(receptionPoints, index, updated)
      writeAudit(
        active
          ? 'petitions.reception-point.reactivated'
          : 'petitions.reception-point.deactivated',
        { type: 'reception-point', id },
        mutation,
        {
          previousRevision: current.revision,
          revision: updated.revision,
        },
      )
      return ok(structuredClone(updated))
    },

    async getSettings() {
      return projectPetitionSettings(settings, news, documents)
    },

    async updateSettings(expectedRevision, input, mutation) {
      if (!ensureMunicipality(mutation)) return failure('forbidden')
      if (settings.revision !== expectedRevision) {
        return failure('revision-conflict')
      }
      if (!settingsReferencesExist(input)) return failure('reference-not-found')
      const previousRevision = settings.revision
      settings = {
        requiredSignatureCount: input.requiredSignatureCount,
        signatureDurationDays: input.signatureDurationDays,
        profileRequirements: structuredClone(input.profileRequirements),
        consent: structuredClone(input.consent),
        relatedNewsIds: [...input.relatedNewsIds],
        relatedDocumentIds: [...input.relatedDocumentIds],
        moderationReminderHours: input.moderationReminderHours,
        responseReminderHours: input.responseReminderHours,
        revision: previousRevision + 1,
        createdAt: settings.createdAt,
        updatedAt: mutation.occurredAt.toISOString(),
      }
      writeAudit(
        'petitions.settings.updated',
        { type: 'settings', id: municipalityId },
        mutation,
        { previousRevision, revision: settings.revision },
      )
      return ok(projectPetitionSettings(settings, news, documents))
    },

    async getHelp() {
      return structuredClone(help)
    },

    async updateHelp(expectedRevision, input, mutation) {
      if (!ensureMunicipality(mutation)) return failure('forbidden')
      if (help.revision !== expectedRevision) {
        return failure('revision-conflict')
      }
      const previousRevision = help.revision
      help = {
        content: structuredClone(input.content),
        contentHtml: input.contentHtml,
        version: input.version,
        effectiveAt: input.effectiveAt,
        revision: previousRevision + 1,
        createdAt: help.createdAt,
        updatedAt: mutation.occurredAt.toISOString(),
      }
      writeAudit(
        'petitions.help.updated',
        { type: 'help', id: municipalityId },
        mutation,
        { previousRevision, revision: help.revision },
      )
      return ok(structuredClone(help))
    },

    async listSigners(input) {
      const petition = findPetition(input.petitionId)
      if (!petition) return failure('not-found')
      const query = (input.query ?? '').toLocaleLowerCase('uk-UA')
      const items = petition.votes
        .filter((vote) => {
          if (!query) return true
          return [
            vote.actor.displayName,
            vote.actor.email ?? '',
            vote.actor.phone ?? '',
          ]
            .join(' ')
            .toLocaleLowerCase('uk-UA')
            .includes(query)
        })
        .sort(
          (left, right) =>
            Date.parse(left.signedAt) - Date.parse(right.signedAt),
        )
        .map((vote) => ({
          actor: structuredClone(vote.actor),
          signedAt: vote.signedAt,
          consentVersion: vote.consentVersion,
          imported: vote.imported,
        }))
      return ok(pageOf(items, input.page ?? 1, input.pageSize ?? 50))
    },

    async exportSigners(petitionId, format, mutation) {
      if (!ensureMunicipality(mutation)) return failure('forbidden')
      const petition = findPetition(petitionId)
      if (!petition) return failure('not-found')
      if (!options.privateExportWriter) return failure('export-unavailable')
      const votes = [...petition.votes].sort(
        (left, right) =>
          left.signedAt.localeCompare(right.signedAt) ||
          left.actor.actorId.localeCompare(right.actor.actorId),
      )
      const rows: PrivateExportRow[] = votes.map((vote) => ({
        displayName: vote.actor.displayName,
        email: vote.actor.email,
        phone: vote.actor.phone,
        actorId: vote.actor.actorId,
        signedAt: vote.signedAt,
        consentVersion: vote.consentVersion,
        imported: vote.imported,
      }))
      let created: PrivateExportDownload
      try {
        created = await options.privateExportWriter.create({
          columns: petitionSignerExportColumns,
          filenameBase: `petition-${petition.number}-signers-${mutation.occurredAt.toISOString().slice(0, 10)}`,
          format,
          generatedAt: mutation.occurredAt,
          rows,
          sheetName: 'Підписанти',
        })
      } catch (error) {
        if (error instanceof PrivateExportError) return failure('export-limit')
        throw error
      }
      writeAudit(
        'petitions.signers.exported',
        { type: 'export', id: created.objectId },
        mutation,
        { format, rowCount: rows.length },
      )
      return ok({
        download: {
          url: created.url,
          filename: created.filename,
          mediaType: created.mediaType,
          expiresAt: created.expiresAt,
        },
        rowCount: rows.length,
      })
    },

    async statistics(input) {
      const selected = petitions.filter((record) => adminMatches(record, input))
      const signerIds = new Set(
        selected.flatMap((record) =>
          record.votes.map((vote) => vote.actor.actorId),
        ),
      )
      return {
        petitions: selected.length,
        uniqueAuthors: new Set(selected.map(({ author }) => author.actorId))
          .size,
        signatures: selected.reduce(
          (total, petition) => total + petition.votes.length,
          0,
        ),
        uniqueSigners: signerIds.size,
        byCategory: countBy(
          selected.map((record) => {
            const category = categories.find(
              ({ id }) => id === record.categoryId,
            )
            return {
              key: record.categoryId,
              label: category?.label ?? 'Невідома категорія',
            }
          }),
        ),
        byLifecycle: countBy(
          selected.map((record) => ({
            key: record.lifecycle,
            label: record.lifecycle,
          })),
        ),
        byResponsible: countBy(
          selected.map((record) => ({
            key: record.responsible?.referenceId ?? 'unassigned',
            label: record.responsible?.title ?? 'Не призначено',
          })),
        ),
      }
    },

    async listNotifications(input) {
      const selected = notifications
        .filter(
          (delivery) =>
            (input.petitionId === null ||
              input.petitionId === undefined ||
              delivery.petitionId === input.petitionId) &&
            (!input.states?.length || input.states.includes(delivery.state)),
        )
        .sort(
          (left, right) =>
            Date.parse(right.createdAt) - Date.parse(left.createdAt),
        )
      return pageOf(selected, input.page ?? 1, input.pageSize ?? 50)
    },

    async retryNotification(deliveryId, mutation) {
      if (!ensureMunicipality(mutation)) return failure('forbidden')
      const index = notifications.findIndex(({ id }) => id === deliveryId)
      const current = notifications[index]
      if (!current) return failure('not-found')
      if (current.state !== 'failed') {
        return failure('notification-state-conflict')
      }
      const now = mutation.occurredAt.toISOString()
      const updated: PetitionNotificationDelivery = {
        ...current,
        state: 'pending',
        attemptCount: current.attemptCount + 1,
        nextAttemptAt: now,
        deliveredAt: null,
        lastErrorCode: null,
        updatedAt: now,
      }
      notifications = replaceAt(notifications, index, updated)
      outboxIntents.push({
        id: generateId(),
        petitionId: current.petitionId,
        kind: 'notification',
        templateKey: current.templateKey,
        recipientActorId: null,
        lifecycleEventId: null,
        availableAt: now,
        processedAt: null,
        createdAt: now,
      })
      writeAudit(
        'petitions.notification-retried',
        { type: 'notification', id: deliveryId },
        mutation,
      )
      return ok(structuredClone(updated))
    },

    listRetainedPetitions() {
      return petitions.map((item) => structuredClone(item))
    },

    listAuditEvents() {
      return auditEvents.map((item) => structuredClone(item))
    },

    listOutboxIntents() {
      return outboxIntents.map((item) => structuredClone(item))
    },

    snapshot() {
      return {
        municipalityId,
        numberSequence,
        settings: structuredClone(settings),
        help: structuredClone(help),
        categories: categories.map((item) => structuredClone(item)),
        receptionPoints: receptionPoints.map((item) => structuredClone(item)),
        petitions: petitions.map((item) => structuredClone(item)),
        members: members.map((item) => structuredClone(item)),
        storedObjects: storedObjects.map((item) => structuredClone(item)),
        communityStructureUnits: units.map((item) => structuredClone(item)),
        enterprises: enterprises.map((item) => structuredClone(item)),
        news: news.map((item) => structuredClone(item)),
        documents: documents.map((item) => structuredClone(item)),
        notifications: notifications.map((item) => structuredClone(item)),
        auditEvents: auditEvents.map((item) => structuredClone(item)),
        outboxIntents: outboxIntents.map((item) => structuredClone(item)),
      }
    },
  }

  return repository
}
