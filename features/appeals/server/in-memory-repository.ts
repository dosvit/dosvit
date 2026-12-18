import { communityStructurePublicUnitPath } from '@dosvit/community-structure/definition'
import type {
  AppealAddress,
  AppealAdminDetail,
  AppealMineDetail,
  AppealPublicDetail,
  AppealResponsible,
  AppealSettings,
  AppealStatus,
  AppealStatusBehavior,
  AppealSummary,
  AppealTopic,
} from '@dosvit/contracts/appeals'
import {
  type PrivateExportColumn,
  type PrivateExportDownload,
  PrivateExportError,
  type PrivateExportRow,
  type PrivateExportWriter,
} from '@dosvit/private-exports'
import type {
  AppealActorSnapshot,
  AppealAdminListInput,
  AppealDictionaryValue,
  AppealDownload,
  AppealFileLinkRecord,
  AppealNotificationDelivery,
  AppealPublicListInput,
  AppealRecord,
  AppealResponsibleRecord,
  AppealsRepositorySeed,
  AppealTransitionRule,
} from './model'
import type {
  AppealContentCommand,
  AppealDictionaryWrite,
  AppealsAuditEvent,
  AppealsAuditWriter,
  AppealsFailure,
  AppealsMutation,
  AppealsResult,
  AppealTransitionCommand,
  InMemoryAppealsRepository,
} from './repository'

const downloadLifetimeMilliseconds = 5 * 60 * 1_000
const maximumFileBytes = 10 * 1_024 * 1_024
const typeLabels = {
  proposal: 'Пропозиція',
  complaint: 'Скарга',
  application: 'Заява',
} as const

const appealExportColumns = [
  { key: 'number', header: 'Номер', width: 18 },
  { key: 'createdAt', header: 'Створено', width: 24 },
  { key: 'updatedAt', header: 'Оновлено', width: 24 },
  { key: 'source', header: 'Джерело', width: 18 },
  { key: 'type', header: 'Тип', width: 18 },
  { key: 'topic', header: 'Тема', width: 24 },
  { key: 'status', header: 'Статус', width: 24 },
  { key: 'isPublic', header: 'Публічне', width: 12 },
  { key: 'authorName', header: 'Заявник', width: 28 },
  { key: 'authorEmail', header: 'Email заявника', width: 30 },
  { key: 'authorPhone', header: 'Телефон заявника', width: 20 },
  { key: 'authorId', header: 'ID заявника', width: 38 },
  { key: 'body', header: 'Текст звернення', width: 60 },
  { key: 'response', header: 'Відповідь', width: 60 },
  { key: 'address', header: 'Адреса', width: 50 },
  { key: 'locality', header: 'Населений пункт', width: 24 },
  { key: 'street', header: 'Вулиця', width: 24 },
  { key: 'building', header: 'Будинок', width: 14 },
  { key: 'apartment', header: 'Квартира', width: 14 },
  { key: 'responsible', header: 'Відповідальний', width: 36 },
] as const satisfies readonly PrivateExportColumn[]

const ok = <T>(value: T): AppealsResult<T> => ({ kind: 'ok', value })
const failure = (kind: AppealsFailure['kind']): AppealsFailure => ({ kind })

const cloneRecord = (record: AppealRecord): AppealRecord =>
  structuredClone(record)

const byPosition = (
  left: {
    readonly position: number
    readonly id?: string
    readonly relationId?: string
  },
  right: {
    readonly position: number
    readonly id?: string
    readonly relationId?: string
  },
): number =>
  left.position - right.position ||
  (left.id ?? left.relationId ?? '').localeCompare(
    right.id ?? right.relationId ?? '',
  )

const publicAddress = (address: AppealAddress | null) =>
  address
    ? {
        // Street/building/apartment remain owner/staff data until a municipality
        // approves a more precise public-address policy.
        displayLabel:
          address.locality ?? address.region ?? 'Територіальна прив’язка',
        locality: address.locality,
        latitude:
          address.latitude === null
            ? null
            : Math.round(address.latitude * 1_000) / 1_000,
        longitude:
          address.longitude === null
            ? null
            : Math.round(address.longitude * 1_000) / 1_000,
      }
    : null

const storedFileFor = ({
  objectId: _objectId,
  ...file
}: AppealFileLinkRecord) => file

const mediaFor = (files: readonly AppealFileLinkRecord[]) => ({
  cover: (() => {
    const cover = files.find(({ role }) => role === 'cover')
    return cover ? storedFileFor(cover) : null
  })(),
  gallery: files
    .filter(({ role }) => role === 'gallery')
    .sort(byPosition)
    .map(storedFileFor),
  videos: files
    .filter(({ role }) => role === 'video')
    .sort(byPosition)
    .map(storedFileFor),
  documents: files
    .filter(({ role }) => role === 'document')
    .sort(byPosition)
    .map(storedFileFor),
})

const statusReference = (status: AppealStatus) => ({
  id: status.id,
  code: status.code,
  label: status.label,
  color: status.color,
  behavior: status.behavior,
})

const topicReference = (topic: AppealTopic) => ({
  id: topic.id,
  code: topic.code,
  label: topic.label,
  color: topic.color,
})

const countPage = <T>(rows: readonly T[], page: number, pageSize: number) => ({
  items: rows.slice((page - 1) * pageSize, page * pageSize),
  page,
  pageSize,
  total: rows.length,
})

const normalizedQuery = (query: string): string =>
  query.trim().toLocaleLowerCase('uk-UA')

const relationId = (
  responsible: AppealResponsibleRecord | null,
): string | null => responsible?.referenceId ?? null

const isInDateRange = (
  createdAt: string,
  from: string | null,
  to: string | null,
): boolean =>
  (from === null || createdAt >= from) && (to === null || createdAt <= to)

const auditEvent = (
  action: AppealsAuditEvent['action'],
  target: AppealsAuditEvent['target'],
  mutation: AppealsMutation,
  details: Partial<AppealsAuditEvent['details']> = {},
): AppealsAuditEvent => ({
  featureKey: 'appeals',
  action,
  actor: {
    id: mutation.actor.actorId,
    municipalityId: mutation.actor.municipalityId,
    subject: mutation.actor.subject,
    organizationId: mutation.actor.organizationId,
  },
  requestId: mutation.requestId,
  target,
  details: {
    previousRevision: null,
    revision: null,
    fromStatusId: null,
    toStatusId: null,
    representedActorId: null,
    format: null,
    rowCount: null,
    ...details,
  },
  occurredAt: mutation.occurredAt,
})

const addressFromSelection = (
  selection: AppealContentCommand['address'],
  registrationAddress: AppealAddress | null,
  livingAddress: AppealAddress | null,
): AppealsResult<AppealAddress | null> => {
  switch (selection.kind) {
    case 'none':
      return ok(null)
    case 'profile-registration':
      return registrationAddress
        ? ok(structuredClone(registrationAddress))
        : failure('profile-incomplete')
    case 'profile-living':
      return livingAddress
        ? ok(structuredClone(livingAddress))
        : failure('profile-incomplete')
    case 'custom':
      return ok(structuredClone(selection.address))
  }
}

const profileSatisfies = (
  profile: AppealsRepositorySeed['members'][number],
  settings: AppealsRepositorySeed['settings'],
): boolean => {
  const requirements = settings.profileRequirements
  const addressReady =
    requirements.addressMode === 'none' ||
    (requirements.addressMode === 'registration' &&
      profile.registrationAddress !== null) ||
    (requirements.addressMode === 'living' && profile.livingAddress !== null) ||
    (requirements.addressMode === 'either' &&
      (profile.registrationAddress !== null ||
        profile.livingAddress !== null)) ||
    (requirements.addressMode === 'both' &&
      profile.registrationAddress !== null &&
      profile.livingAddress !== null)
  return (
    addressReady &&
    (!requirements.requireBirthDate || profile.birthDate !== null) &&
    (!requirements.requirePhone || profile.actor.phone !== null) &&
    (!requirements.requireEmail || profile.actor.email !== null) &&
    (!requirements.requireSocialStatus || profile.socialStatus !== null) &&
    (!requirements.requirePreferentialCategory ||
      profile.preferentialCategory !== null)
  )
}

const roleAllowsMediaType = (
  role: AppealFileLinkRecord['role'],
  mediaType: string,
): boolean => {
  switch (role) {
    case 'cover':
    case 'gallery':
      return mediaType === 'image/jpeg' || mediaType === 'image/png'
    case 'video':
      return mediaType === 'video/mp4'
    case 'document':
      return mediaType === 'application/pdf'
  }
}

/**
 * A complete municipality-local implementation used by tests and host
 * composition. The write queue models one database transaction boundary and
 * prevents count/sequence races in concurrent test calls.
 */
export const createInMemoryAppealsRepository = (
  originalSeed: AppealsRepositorySeed,
  options: {
    readonly appendAuditEvent?: AppealsAuditWriter['append']
    readonly generateId?: () => string
    readonly objectDownloadUrl?: (
      objectId: string,
      objectKey: string,
      expiresAt: Date,
    ) => string
    readonly privateExportWriter?: PrivateExportWriter
  } = {},
): InMemoryAppealsRepository => {
  const seed = structuredClone(originalSeed)
  const generateId = options.generateId ?? (() => crypto.randomUUID())
  let numberSequence = seed.numberSequence
  let workflowRevision = seed.workflowRevision
  let settings = structuredClone(seed.settings)
  const topics = new Map(seed.topics.map((topic) => [topic.id, topic]))
  const statuses = new Map(seed.statuses.map((status) => [status.id, status]))
  const transitions = new Map(
    seed.transitionRules.map((transition) => [transition.id, transition]),
  )
  const appeals = new Map(
    seed.appeals.map((appeal) => [appeal.id, cloneRecord(appeal)]),
  )
  const members = new Map(
    seed.members.map((member) => [member.actor.actorId, member]),
  )
  const membersByProfileId = new Map(
    seed.members.map((member) => [member.profileId, member]),
  )
  const objects = new Map(
    seed.storedObjects.map((object) => [object.id, object]),
  )
  const units = new Map(
    seed.communityStructureUnits.map((unit) => [unit.id, unit]),
  )
  const enterprises = new Map(
    seed.enterprises.map((enterprise) => [enterprise.id, enterprise]),
  )
  const documents = new Map(
    seed.documents.map((document) => [document.id, document]),
  )
  const notifications = new Map(
    seed.notifications.map((notification) => [notification.id, notification]),
  )
  const auditEvents: AppealsAuditEvent[] = []
  let writeTail: Promise<void> = Promise.resolve()

  const locked = async <T>(operation: () => Promise<T>): Promise<T> => {
    const previous = writeTail
    let release = (): void => undefined
    writeTail = new Promise<void>((resolve) => {
      release = resolve
    })
    await previous
    try {
      return await operation()
    } finally {
      release()
    }
  }

  const recordAudit = async (event: AppealsAuditEvent): Promise<void> => {
    await options.appendAuditEvent?.(event)
    auditEvents.push(structuredClone(event))
  }

  const currentSettings = (): AppealSettings => ({
    profileRequirements: structuredClone(settings.profileRequirements),
    rules: structuredClone(settings.rules),
    terms: structuredClone(settings.terms),
    relatedDocuments: settings.relatedDocumentIds.flatMap((id) => {
      const document = documents.get(id)
      return document ? [structuredClone(document)] : []
    }),
    reminderAfterHours: settings.reminderAfterHours,
    revision: settings.revision,
    createdAt: settings.createdAt,
    updatedAt: settings.updatedAt,
  })

  const resolvedResponsible = (
    responsible: AppealResponsibleRecord | null,
  ): AppealResponsible | null => {
    if (!responsible) {
      return null
    }
    if (responsible.kind === 'community-structure-unit') {
      const unit = units.get(responsible.referenceId)
      return {
        kind: 'community-structure-unit',
        unit: unit ? structuredClone(unit) : null,
        title: unit?.label ?? responsible.title,
        publicPath: unit
          ? communityStructurePublicUnitPath(unit.slug)
          : responsible.publicPath,
        isHistorical: responsible.isHistorical || !unit,
      }
    }
    const enterprise = enterprises.get(responsible.referenceId)
    return {
      kind: 'enterprise',
      enterprise: enterprise ? structuredClone(enterprise) : null,
      title: enterprise?.title ?? responsible.title,
      publicPath: enterprise?.publicPath ?? responsible.publicPath,
      isHistorical: responsible.isHistorical || !enterprise,
    }
  }

  const dictionaryFor = (record: AppealRecord) => {
    const topic = topics.get(record.topicId)
    const status = statuses.get(record.statusId)
    if (!topic || !status) {
      throw new Error(`Appeal ${record.id} has a missing dictionary reference.`)
    }
    return { topic, status }
  }

  const summaryFor = (record: AppealRecord): AppealSummary => {
    const { topic, status } = dictionaryFor(record)
    return {
      id: record.id,
      number: record.number,
      type: record.type,
      topic: topicReference(topic),
      status: statusReference(status),
      responsible: resolvedResponsible(record.responsible),
      publicAddress: publicAddress(record.address),
      bodyExcerpt: record.bodyText.slice(0, 500),
      publicPath: `/appeals/list/${record.id}`,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    }
  }

  const publicHistoryFor = (record: AppealRecord) =>
    record.history.map((event) => ({
      id: event.id,
      fromStatus: event.fromStatus ? statusReference(event.fromStatus) : null,
      toStatus: statusReference(event.toStatus),
      createdAt: event.createdAt,
    }))

  const mineFor = (record: AppealRecord): AppealMineDetail => ({
    ...summaryFor(record),
    source: record.source,
    isPublic: record.isPublic,
    bodyHtml: record.bodyHtml,
    responseHtml: record.responseHtml,
    address: structuredClone(record.address),
    media: structuredClone(mediaFor(record.files)),
    history: publicHistoryFor(record),
    revision: record.revision,
  })

  const adminFor = (record: AppealRecord): AppealAdminDetail => ({
    ...mineFor(record),
    author: structuredClone(record.author),
    submittedBy: structuredClone(record.submittedBy),
    body: structuredClone(record.body),
    response: structuredClone(record.response),
    history: record.history.map((event) => structuredClone(event)),
  })

  const publicFor = (record: AppealRecord): AppealPublicDetail => ({
    ...summaryFor(record),
    bodyHtml: record.bodyHtml,
    responseHtml: record.responseHtml,
    media: structuredClone(mediaFor(record.files)),
    history: publicHistoryFor(record),
  })

  const isPublic = (record: AppealRecord): boolean =>
    record.isPublic && dictionaryFor(record).status.isPublic

  const commonFilter = (
    record: AppealRecord,
    input: AppealPublicListInput | AppealAdminListInput,
  ): boolean => {
    const { topic, status } = dictionaryFor(record)
    const query = normalizedQuery(input.query)
    const responsible = resolvedResponsible(record.responsible)
    const haystack = [
      record.number,
      record.bodyText,
      record.responseText ?? '',
      topic.label,
      status.label,
      responsible?.title ?? '',
      record.address?.displayLabel ?? '',
    ]
      .join(' ')
      .toLocaleLowerCase('uk-UA')
    return (
      (query.length === 0 || haystack.includes(query)) &&
      (input.type.length === 0 || input.type.includes(record.type)) &&
      (input.topicIds.length === 0 ||
        input.topicIds.includes(record.topicId)) &&
      (input.statusIds.length === 0 ||
        input.statusIds.includes(record.statusId)) &&
      (input.responsibleIds.length === 0 ||
        (relationId(record.responsible) !== null &&
          input.responsibleIds.includes(
            relationId(record.responsible) as string,
          ))) &&
      isInDateRange(record.createdAt, input.createdFrom, input.createdTo)
    )
  }

  const adminRows = (input: AppealAdminListInput): AppealRecord[] =>
    [...appeals.values()].filter((record) => {
      const status = statuses.get(record.statusId)
      return (
        commonFilter(record, input) &&
        (input.sources.length === 0 || input.sources.includes(record.source)) &&
        (input.privacy === 'all' ||
          (input.privacy === 'public' ? record.isPublic : !record.isPublic)) &&
        (input.behaviors.length === 0 ||
          (status !== undefined && input.behaviors.includes(status.behavior)))
      )
    })

  const sortRecords = (
    records: AppealRecord[],
    sort: AppealPublicListInput['sort'] | AppealAdminListInput['sort'],
  ): AppealRecord[] =>
    records.sort((left, right) => {
      switch (sort) {
        case 'created-asc':
          return (
            left.createdAt.localeCompare(right.createdAt) ||
            left.id.localeCompare(right.id)
          )
        case 'updated-desc':
          return (
            right.updatedAt.localeCompare(left.updatedAt) ||
            left.id.localeCompare(right.id)
          )
        case 'number-asc':
          return left.number.localeCompare(right.number, 'uk-UA', {
            numeric: true,
          })
        case 'number-desc':
          return right.number.localeCompare(left.number, 'uk-UA', {
            numeric: true,
          })
        case 'created-desc':
          return (
            right.createdAt.localeCompare(left.createdAt) ||
            left.id.localeCompare(right.id)
          )
      }
      return 0
    })

  const validateFiles = (
    input: AppealContentCommand,
    retained: AppealRecord | null,
  ): AppealsResult<readonly AppealFileLinkRecord[]> => {
    const requested = [
      ...(input.coverObjectId
        ? [
            {
              objectId: input.coverObjectId,
              title: null,
              position: 0,
              role: 'cover' as const,
            },
          ]
        : []),
      ...input.gallery.map((file) => ({ ...file, role: 'gallery' as const })),
      ...input.videos.map((file) => ({ ...file, role: 'video' as const })),
      ...input.documents.map((file) => ({
        ...file,
        role: 'document' as const,
      })),
    ]
    const retainedByRoleAndObject = new Map(
      (retained?.files ?? []).map((file) => [
        `${file.role}:${file.objectId}`,
        file,
      ]),
    )
    const links: AppealFileLinkRecord[] = []
    for (const file of requested) {
      const object = objects.get(file.objectId)
      const retainedLink = retainedByRoleAndObject.get(
        `${file.role}:${file.objectId}`,
      )
      if (
        !object ||
        object.municipalityId !== seed.municipalityId ||
        object.ownerFeature !== 'appeals' ||
        (!retainedLink && object.state !== 'ready') ||
        object.byteSize <= 0 ||
        object.byteSize > maximumFileBytes ||
        !roleAllowsMediaType(file.role, object.mediaType)
      ) {
        return failure('file-invalid')
      }
      links.push({
        relationId: retainedLink?.relationId ?? generateId(),
        objectId: object.id,
        role: file.role,
        title: file.title,
        position: file.position,
        originalName: object.originalName,
        mediaType: object.mediaType as AppealFileLinkRecord['mediaType'],
        byteSize: object.byteSize,
      })
    }
    if (
      links.reduce((total, file) => total + file.byteSize, 0) > maximumFileBytes
    ) {
      return failure('file-invalid')
    }
    return ok(links)
  }

  const contentDependencies = (
    actorId: string,
    input: AppealContentCommand,
    retained: AppealRecord | null,
  ): AppealsResult<{
    readonly profile: AppealsRepositorySeed['members'][number]
    readonly address: AppealAddress | null
    readonly files: readonly AppealFileLinkRecord[]
  }> => {
    const profile = members.get(actorId)
    if (!profile || !profileSatisfies(profile, settings)) {
      return failure('profile-incomplete')
    }
    const topic = topics.get(input.topicId)
    if (!topic) {
      return failure('reference-not-found')
    }
    if (!topic.isActive && retained?.topicId !== topic.id) {
      return failure('inactive-reference')
    }
    if (input.bodyText.trim().length === 0) {
      return failure('body-empty')
    }
    const address = addressFromSelection(
      input.address,
      profile.registrationAddress,
      profile.livingAddress,
    )
    if (address.kind !== 'ok') {
      return address
    }
    const files = validateFiles(input, retained)
    if (files.kind !== 'ok') {
      return files
    }
    return ok({ profile, address: address.value, files: files.value })
  }

  const actorSnapshot = (mutation: AppealsMutation): AppealActorSnapshot => ({
    actorId: mutation.actor.actorId,
    displayName: mutation.actor.displayName,
    email: mutation.actor.email,
    phone: mutation.actor.phone,
  })

  const initialStatus = (): AppealStatus | null => {
    const candidates = [...statuses.values()].filter(
      (status) =>
        status.isActive &&
        status.isInitial &&
        status.behavior !== 'legacy-other',
    )
    return candidates.length === 1 ? (candidates[0] ?? null) : null
  }

  const createAppeal = async (
    authorActorId: string,
    input: AppealContentCommand,
    mutation: AppealsMutation,
    source: 'citizen' | 'admin',
  ): Promise<AppealsResult<AppealRecord>> =>
    locked(async () => {
      const dependencies = contentDependencies(authorActorId, input, null)
      const status = initialStatus()
      if (dependencies.kind !== 'ok' || !status) {
        return dependencies.kind === 'ok'
          ? failure('invalid-state')
          : dependencies
      }
      const timestamp = mutation.occurredAt.toISOString()
      const id = generateId()
      const author =
        source === 'citizen'
          ? actorSnapshot(mutation)
          : structuredClone(dependencies.value.profile.actor)
      const submittedBy = actorSnapshot(mutation)
      const nextNumber = numberSequence + 1
      const statusEvent = {
        id: generateId(),
        fromStatus: null,
        toStatus: structuredClone(status),
        actor: submittedBy,
        reason: null,
        createdAt: timestamp,
        imported: false,
      }
      const record: AppealRecord = {
        id,
        number: `ЗВ-${String(nextNumber).padStart(6, '0')}`,
        source,
        type: input.type,
        isPublic: input.isPublic,
        topicId: input.topicId,
        statusId: status.id,
        author,
        submittedBy,
        body: structuredClone(input.body),
        bodyHtml: input.bodyHtml,
        bodyText: input.bodyText,
        response: null,
        responseHtml: null,
        responseText: null,
        address: dependencies.value.address,
        responsible: null,
        files: dependencies.value.files,
        history: [statusEvent],
        revision: 0,
        createdAt: timestamp,
        updatedAt: timestamp,
      }
      const notification: AppealNotificationDelivery = {
        id: generateId(),
        appealId: id,
        templateKey: 'appeal-submitted',
        state: 'pending',
        attemptCount: 0,
        nextAttemptAt: timestamp,
        deliveredAt: null,
        lastErrorCode: null,
        createdAt: timestamp,
        updatedAt: timestamp,
      }
      await recordAudit(
        auditEvent('appeals.created', { type: 'appeal', id }, mutation, {
          revision: 0,
          toStatusId: status.id,
          representedActorId: source === 'admin' ? author.actorId : null,
        }),
      )
      numberSequence = nextNumber
      appeals.set(id, cloneRecord(record))
      notifications.set(notification.id, notification)
      return ok(record)
    })

  const download = (
    relation: AppealFileLinkRecord,
    now: Date,
  ): AppealDownload | null => {
    const object = objects.get(relation.objectId)
    if (!object || object.state === 'deleted') {
      return null
    }
    const expiresAt = new Date(now.getTime() + downloadLifetimeMilliseconds)
    return {
      url:
        options.objectDownloadUrl?.(object.id, object.objectKey, expiresAt) ??
        `https://objects.example.test/${encodeURIComponent(seed.municipalityId)}/${encodeURIComponent(object.objectKey)}?expires=${encodeURIComponent(expiresAt.toISOString())}`,
      filename: object.originalName,
      mediaType: object.mediaType,
      expiresAt: expiresAt.toISOString(),
    }
  }

  const relationOwner = (
    requestedRelationId: string,
  ): {
    readonly record: AppealRecord
    readonly relation: AppealFileLinkRecord
  } | null => {
    for (const record of appeals.values()) {
      const relation = record.files.find(
        ({ relationId: id }) => id === requestedRelationId,
      )
      if (relation) {
        return { record, relation }
      }
    }
    return null
  }

  const resolveResponsibleWrite = (
    input: AppealTransitionCommand['responsible'],
  ): AppealsResult<AppealResponsibleRecord | null> => {
    if (!input) {
      return ok(null)
    }
    if (input.kind === 'community-structure-unit') {
      const unit = units.get(input.id)
      return unit
        ? ok({
            kind: input.kind,
            referenceId: input.id,
            title: unit.label,
            publicPath: communityStructurePublicUnitPath(unit.slug),
            isHistorical: false,
          })
        : failure('reference-not-found')
    }
    const enterprise = enterprises.get(input.id)
    if (!enterprise) {
      return failure('reference-not-found')
    }
    if (enterprise.status !== 'active') {
      return failure('inactive-reference')
    }
    return ok({
      kind: input.kind,
      referenceId: input.id,
      title: enterprise.title,
      publicPath: enterprise.publicPath,
      isHistorical: false,
    })
  }

  const statusWriteIsConsistent = (input: AppealDictionaryWrite): boolean =>
    input.behavior !== undefined &&
    input.isPublic !== undefined &&
    input.isInitial !== undefined &&
    input.isTerminal !== undefined &&
    !(input.behavior === 'legacy-other' && input.isInitial) &&
    !(input.isInitial && input.isTerminal)

  const listCounts = (
    rows: readonly AppealRecord[],
    key: (record: AppealRecord) => {
      readonly key: string
      readonly label: string
    },
  ) => {
    const counts = new Map<string, { label: string; count: number }>()
    for (const row of rows) {
      const value = key(row)
      const current = counts.get(value.key)
      counts.set(value.key, {
        label: value.label,
        count: (current?.count ?? 0) + 1,
      })
    }
    return [...counts.entries()]
      .map(([entryKey, value]) => ({ key: entryKey, ...value }))
      .sort(
        (left, right) =>
          right.count - left.count ||
          left.label.localeCompare(right.label, 'uk-UA'),
      )
  }

  return {
    async overview() {
      const publicRows = [...appeals.values()].filter(isPublic)
      const latest = sortRecords(publicRows, 'created-desc')
        .slice(0, 12)
        .map(summaryFor)
      return {
        settings: currentSettings(),
        hotline: structuredClone(seed.hotline),
        publicAppeals: publicRows.length,
        resolvedAppeals: publicRows.filter(
          (record) => dictionaryFor(record).status.behavior === 'resolved',
        ).length,
        latest,
      }
    },

    async listPublic(input) {
      let rows = [...appeals.values()].filter(
        (record) => isPublic(record) && commonFilter(record, input),
      )
      if (input.hasMapPosition !== null) {
        rows = rows.filter((record) => {
          const hasPosition =
            record.address !== null &&
            record.address.latitude !== null &&
            record.address.longitude !== null
          return hasPosition === input.hasMapPosition
        })
      }
      return countPage(
        sortRecords(rows, input.sort).map(summaryFor),
        input.page,
        input.pageSize,
      )
    },

    async findPublic(id) {
      const record = appeals.get(id)
      return record && isPublic(record) ? publicFor(record) : null
    },

    async listMine(actorId, input) {
      const rows = sortRecords(
        [...appeals.values()].filter(
          (record) =>
            record.author.actorId === actorId &&
            (input.statusIds.length === 0 ||
              input.statusIds.includes(record.statusId)),
        ),
        'created-desc',
      )
      return countPage(rows.map(summaryFor), input.page, input.pageSize)
    },

    async findMine(actorId, id) {
      const record = appeals.get(id)
      if (!record) {
        return failure('not-found')
      }
      return record.author.actorId === actorId
        ? ok(mineFor(record))
        : failure('forbidden')
    },

    async createMine(authorActorId, input, mutation) {
      const result = await createAppeal(
        authorActorId,
        input,
        mutation,
        'citizen',
      )
      return result.kind === 'ok' ? ok(mineFor(result.value)) : result
    },

    async createForMember(memberProfileId, input, mutation) {
      const profile = membersByProfileId.get(memberProfileId)
      if (!profile) {
        return failure('profile-incomplete')
      }
      const result = await createAppeal(
        profile.actor.actorId,
        input,
        mutation,
        'admin',
      )
      return result.kind === 'ok' ? ok(adminFor(result.value)) : result
    },

    async adminReferences() {
      return {
        workflowRevision,
        topics: [...topics.values()]
          .sort(byPosition)
          .map((topic) => structuredClone(topic)),
        statuses: [...statuses.values()]
          .sort(byPosition)
          .map((status) => structuredClone(status)),
        transitionRules: [...transitions.values()].map((transition) =>
          structuredClone(transition),
        ),
        communityStructureUnits: [...units.values()].map((unit) =>
          structuredClone(unit),
        ),
        enterprises: [...enterprises.values()].map((enterprise) =>
          structuredClone(enterprise),
        ),
        documents: [...documents.values()].map((document) =>
          structuredClone(document),
        ),
      }
    },

    async listAdmin(input) {
      return countPage(
        sortRecords(adminRows(input), input.sort).map(adminFor),
        input.page,
        input.pageSize,
      )
    },

    async findAdmin(id) {
      const record = appeals.get(id)
      return record ? adminFor(record) : null
    },

    async updateContent(input, mutation) {
      return locked(async () => {
        const previous = appeals.get(input.id)
        if (!previous) {
          return failure('not-found')
        }
        if (previous.revision !== input.expectedRevision) {
          return failure('revision-conflict')
        }
        const dependencies = contentDependencies(
          previous.author.actorId,
          input,
          previous,
        )
        if (dependencies.kind !== 'ok') {
          return dependencies
        }
        const revision = previous.revision + 1
        const updated: AppealRecord = {
          ...previous,
          type: input.type,
          topicId: input.topicId,
          isPublic: input.isPublic,
          body: structuredClone(input.body),
          bodyHtml: input.bodyHtml,
          bodyText: input.bodyText,
          address: dependencies.value.address,
          files: dependencies.value.files,
          revision,
          updatedAt: mutation.occurredAt.toISOString(),
        }
        await recordAudit(
          auditEvent(
            'appeals.content-updated',
            { type: 'appeal', id: previous.id },
            mutation,
            {
              previousRevision: previous.revision,
              revision,
              representedActorId: previous.author.actorId,
            },
          ),
        )
        appeals.set(updated.id, cloneRecord(updated))
        return ok(adminFor(updated))
      })
    },

    async transition(input, mutation) {
      return locked(async () => {
        const previous = appeals.get(input.id)
        if (!previous) {
          return failure('not-found')
        }
        if (previous.revision !== input.expectedRevision) {
          return failure('revision-conflict')
        }
        const target = statuses.get(input.targetStatusId)
        const rule = [...transitions.values()].find(
          (candidate) =>
            candidate.isActive &&
            candidate.fromStatusId === previous.statusId &&
            candidate.toStatusId === input.targetStatusId,
        )
        if (!target?.isActive) {
          return failure('reference-not-found')
        }
        if (!rule) {
          return failure('invalid-state')
        }
        const responsibleResult = resolveResponsibleWrite(input.responsible)
        if (responsibleResult.kind !== 'ok') {
          return responsibleResult
        }
        const responsible = responsibleResult.value ?? previous.responsible
        const response = input.response ?? previous.response
        const responseHtml = input.response
          ? input.responseHtml
          : previous.responseHtml
        const responseText = input.response
          ? input.responseText
          : previous.responseText
        if (rule.requiresResponse && (!response || !responseText?.trim())) {
          return failure('invalid-state')
        }
        if (rule.requiresResponsible && !responsible) {
          return failure('invalid-state')
        }
        const fromStatus = statuses.get(previous.statusId)
        if (!fromStatus) {
          return failure('invalid-state')
        }
        const timestamp = mutation.occurredAt.toISOString()
        const revision = previous.revision + 1
        const event = {
          id: generateId(),
          fromStatus: structuredClone(fromStatus),
          toStatus: structuredClone(target),
          actor: actorSnapshot(mutation),
          reason: input.reason,
          createdAt: timestamp,
          imported: false,
        }
        const updated: AppealRecord = {
          ...previous,
          statusId: target.id,
          response: structuredClone(response),
          responseHtml,
          responseText,
          responsible,
          history: [...previous.history, event],
          revision,
          updatedAt: timestamp,
        }
        const notification: AppealNotificationDelivery = {
          id: generateId(),
          appealId: previous.id,
          templateKey: `appeal-status-${target.behavior}`,
          state: 'pending',
          attemptCount: 0,
          nextAttemptAt: timestamp,
          deliveredAt: null,
          lastErrorCode: null,
          createdAt: timestamp,
          updatedAt: timestamp,
        }
        await recordAudit(
          auditEvent(
            'appeals.transitioned',
            { type: 'appeal', id: previous.id },
            mutation,
            {
              previousRevision: previous.revision,
              revision,
              fromStatusId: previous.statusId,
              toStatusId: target.id,
              representedActorId: previous.author.actorId,
            },
          ),
        )
        appeals.set(updated.id, cloneRecord(updated))
        notifications.set(notification.id, notification)
        return ok(adminFor(updated))
      })
    },

    async downloadPublic(requestedRelationId, now) {
      const owner = relationOwner(requestedRelationId)
      return owner && isPublic(owner.record)
        ? download(owner.relation, now)
        : null
    },

    async downloadMine(actorId, requestedRelationId, now) {
      const owner = relationOwner(requestedRelationId)
      if (!owner) {
        return failure('not-found')
      }
      if (owner.record.author.actorId !== actorId) {
        return failure('forbidden')
      }
      const value = download(owner.relation, now)
      return value ? ok(value) : failure('not-found')
    },

    async downloadAdmin(requestedRelationId, now) {
      const owner = relationOwner(requestedRelationId)
      return owner ? download(owner.relation, now) : null
    },

    async listDictionary(kind, includeInactive) {
      const values: AppealDictionaryValue[] =
        kind === 'topic' ? [...topics.values()] : [...statuses.values()]
      return values
        .filter((value) => includeInactive || value.isActive)
        .sort(byPosition)
        .map((value) => structuredClone(value))
    },

    async createDictionary(kind, input, mutation) {
      return locked(async () => {
        const values = kind === 'topic' ? topics : statuses
        if ([...values.values()].some((value) => value.code === input.code)) {
          return failure('dictionary-conflict')
        }
        if (kind === 'status' && !statusWriteIsConsistent(input)) {
          return failure('dictionary-conflict')
        }
        const timestamp = mutation.occurredAt.toISOString()
        const id = generateId()
        if (kind === 'topic') {
          const topic: AppealTopic = {
            id,
            code: input.code,
            label: input.label,
            color: input.color,
            position: input.position,
            isActive: true,
            revision: 0,
            createdAt: timestamp,
            updatedAt: timestamp,
          }
          await recordAudit(
            auditEvent(
              'appeals.topic.created',
              { type: 'topic', id },
              mutation,
              { revision: 0 },
            ),
          )
          topics.set(id, topic)
          return ok(topic)
        }
        const status: AppealStatus = {
          id,
          code: input.code,
          label: input.label,
          color: input.color as string,
          behavior: input.behavior as AppealStatusBehavior,
          isPublic: input.isPublic as boolean,
          isInitial: input.isInitial as boolean,
          isTerminal: input.isTerminal as boolean,
          isActive: true,
          position: input.position,
          revision: 0,
          createdAt: timestamp,
          updatedAt: timestamp,
        }
        const demoted = status.isInitial
          ? [...statuses.values()].filter(
              (candidate) => candidate.isActive && candidate.isInitial,
            )
          : []
        await recordAudit(
          auditEvent(
            'appeals.status.created',
            { type: 'status', id },
            mutation,
            { revision: 0 },
          ),
        )
        for (const previous of demoted) {
          statuses.set(previous.id, {
            ...previous,
            isInitial: false,
            revision: previous.revision + 1,
            updatedAt: timestamp,
          })
        }
        statuses.set(id, status)
        return ok(status)
      })
    },

    async updateDictionary(kind, input, mutation) {
      return locked(async () => {
        const values = kind === 'topic' ? topics : statuses
        const previous = values.get(input.id)
        if (!previous) {
          return failure('not-found')
        }
        if (previous.revision !== input.expectedRevision) {
          return failure('revision-conflict')
        }
        if (
          [...values.values()].some(
            (value) => value.id !== input.id && value.code === input.code,
          )
        ) {
          return failure('dictionary-conflict')
        }
        if (input.code !== previous.code) {
          return failure('dictionary-conflict')
        }
        if (kind === 'status' && !statusWriteIsConsistent(input)) {
          return failure('dictionary-conflict')
        }
        if (
          kind === 'status' &&
          'behavior' in previous &&
          input.behavior === 'legacy-other' &&
          previous.behavior !== 'legacy-other'
        ) {
          return failure('dictionary-conflict')
        }
        if (
          kind === 'status' &&
          'isInitial' in previous &&
          previous.isInitial &&
          !input.isInitial &&
          ![...statuses.values()].some(
            (status) =>
              status.id !== previous.id && status.isActive && status.isInitial,
          )
        ) {
          return failure('dictionary-conflict')
        }
        const timestamp = mutation.occurredAt.toISOString()
        const revision = previous.revision + 1
        if (kind === 'topic') {
          const topic: AppealTopic = {
            ...(previous as AppealTopic),
            code: input.code,
            label: input.label,
            color: input.color,
            position: input.position,
            revision,
            updatedAt: timestamp,
          }
          await recordAudit(
            auditEvent(
              'appeals.topic.updated',
              { type: 'topic', id: topic.id },
              mutation,
              { previousRevision: previous.revision, revision },
            ),
          )
          topics.set(topic.id, topic)
          return ok(topic)
        }
        const status: AppealStatus = {
          ...(previous as AppealStatus),
          code: input.code,
          label: input.label,
          color: input.color as string,
          behavior: input.behavior as AppealStatusBehavior,
          isPublic: input.isPublic as boolean,
          isInitial: input.isInitial as boolean,
          isTerminal: input.isTerminal as boolean,
          position: input.position,
          revision,
          updatedAt: timestamp,
        }
        const demoted = status.isInitial
          ? [...statuses.values()].filter(
              (candidate) =>
                candidate.id !== status.id &&
                candidate.isActive &&
                candidate.isInitial,
            )
          : []
        await recordAudit(
          auditEvent(
            'appeals.status.updated',
            { type: 'status', id: status.id },
            mutation,
            { previousRevision: previous.revision, revision },
          ),
        )
        for (const candidate of demoted) {
          statuses.set(candidate.id, {
            ...candidate,
            isInitial: false,
            revision: candidate.revision + 1,
            updatedAt: timestamp,
          })
        }
        statuses.set(status.id, status)
        return ok(status)
      })
    },

    async setDictionaryActive(kind, id, expectedRevision, active, mutation) {
      return locked(async () => {
        const values = kind === 'topic' ? topics : statuses
        const previous = values.get(id)
        if (!previous) {
          return failure('not-found')
        }
        if (previous.revision !== expectedRevision) {
          return failure('revision-conflict')
        }
        if (previous.isActive === active) {
          return failure('invalid-state')
        }
        if (!active) {
          const inUse =
            kind === 'topic'
              ? [...appeals.values()].some((appeal) => appeal.topicId === id)
              : [...appeals.values()].some(
                  (appeal) => appeal.statusId === id,
                ) ||
                [...transitions.values()].some(
                  (transition) =>
                    transition.isActive &&
                    (transition.fromStatusId === id ||
                      transition.toStatusId === id),
                ) ||
                ('isInitial' in previous && previous.isInitial)
          if (inUse) {
            return failure('dictionary-in-use')
          }
        }
        if (
          active &&
          kind === 'status' &&
          'isInitial' in previous &&
          previous.isInitial &&
          [...statuses.values()].some(
            (status) => status.id !== id && status.isActive && status.isInitial,
          )
        ) {
          return failure('dictionary-conflict')
        }
        const value = {
          ...previous,
          isActive: active,
          revision: previous.revision + 1,
          updatedAt: mutation.occurredAt.toISOString(),
        } as AppealDictionaryValue
        const action =
          `appeals.${kind}.${active ? 'reactivated' : 'deactivated'}` as AppealsAuditEvent['action']
        await recordAudit(
          auditEvent(action, { type: kind, id }, mutation, {
            previousRevision: previous.revision,
            revision: value.revision,
          }),
        )
        if (kind === 'topic') {
          topics.set(id, value as AppealTopic)
        } else {
          statuses.set(id, value as AppealStatus)
        }
        return ok(value)
      })
    },

    async replaceWorkflow(expectedRevision, inputs, mutation) {
      return locked(async () => {
        if (workflowRevision !== expectedRevision) {
          return failure('revision-conflict')
        }
        const pairs = new Set<string>()
        for (const input of inputs) {
          const from = statuses.get(input.fromStatusId)
          const to = statuses.get(input.toStatusId)
          const pair = `${input.fromStatusId}:${input.toStatusId}`
          if (
            !from ||
            !to ||
            !from.isActive ||
            !to.isActive ||
            from.isTerminal ||
            to.isInitial ||
            pairs.has(pair) ||
            (input.id !== undefined && !transitions.has(input.id))
          ) {
            return failure(
              !from || !to ? 'reference-not-found' : 'dictionary-conflict',
            )
          }
          pairs.add(pair)
        }
        const revision = workflowRevision + 1
        const next = inputs.map((input): AppealTransitionRule => {
          const previous = input.id ? transitions.get(input.id) : undefined
          return {
            id: previous?.id ?? generateId(),
            fromStatusId: input.fromStatusId,
            toStatusId: input.toStatusId,
            requiresResponse: input.requiresResponse,
            requiresResponsible: input.requiresResponsible,
            isActive: input.isActive,
            revision,
          }
        })
        await recordAudit(
          auditEvent(
            'appeals.workflow.replaced',
            { type: 'workflow', id: seed.municipalityId },
            mutation,
            { previousRevision: workflowRevision, revision },
          ),
        )
        transitions.clear()
        for (const transition of next) {
          transitions.set(transition.id, transition)
        }
        workflowRevision = revision
        return ok(next.map((transition) => structuredClone(transition)))
      })
    },

    async getSettings() {
      return currentSettings()
    },

    async updateSettings(expectedRevision, data, mutation) {
      return locked(async () => {
        if (settings.revision !== expectedRevision) {
          return failure('revision-conflict')
        }
        if (data.relatedDocumentIds.some((id) => !documents.has(id))) {
          return failure('reference-not-found')
        }
        const revision = settings.revision + 1
        const nextSettings = {
          profileRequirements: structuredClone(data.profileRequirements),
          rules: structuredClone(data.rules),
          terms: structuredClone(data.terms),
          relatedDocumentIds: [...data.relatedDocumentIds],
          reminderAfterHours: data.reminderAfterHours,
          revision,
          createdAt: settings.createdAt,
          updatedAt: mutation.occurredAt.toISOString(),
        }
        await recordAudit(
          auditEvent(
            'appeals.settings.updated',
            { type: 'settings', id: seed.municipalityId },
            mutation,
            { previousRevision: expectedRevision, revision },
          ),
        )
        settings = nextSettings
        return ok(currentSettings())
      })
    },

    async statistics(input) {
      const rows = adminRows(input)
      return {
        total: rows.length,
        uniqueAuthors: new Set(rows.map((record) => record.author.actorId))
          .size,
        public: rows.filter((record) => record.isPublic).length,
        private: rows.filter((record) => !record.isPublic).length,
        byType: listCounts(rows, (record) => ({
          key: record.type,
          label: typeLabels[record.type],
        })),
        byTopic: listCounts(rows, (record) => {
          const topic = dictionaryFor(record).topic
          return { key: topic.code, label: topic.label }
        }),
        byStatus: listCounts(rows, (record) => {
          const status = dictionaryFor(record).status
          return { key: status.code, label: status.label }
        }),
        byLocality: listCounts(
          rows.filter((record) => record.address?.locality),
          (record) => ({
            key: record.address?.locality ?? 'none',
            label: record.address?.locality ?? 'Без населеного пункту',
          }),
        ),
      }
    },

    async exportRows(input, mutation) {
      if (!options.privateExportWriter) return failure('export-unavailable')
      const rows = sortRecords(adminRows(input.filters), input.filters.sort)
      const exportRows: PrivateExportRow[] = rows.map((record) => {
        const { topic, status } = dictionaryFor(record)
        return {
          number: record.number,
          createdAt: record.createdAt,
          updatedAt: record.updatedAt,
          source: record.source,
          type: typeLabels[record.type],
          topic: topic.label,
          status: status.label,
          isPublic: record.isPublic,
          authorName: record.author.displayName,
          authorEmail: record.author.email,
          authorPhone: record.author.phone,
          authorId: record.author.actorId,
          body: record.bodyText,
          response: record.responseText,
          address: record.address?.displayLabel ?? null,
          locality: record.address?.locality ?? null,
          street: record.address?.street ?? null,
          building: record.address?.building ?? null,
          apartment: record.address?.apartment ?? null,
          responsible: resolvedResponsible(record.responsible)?.title ?? null,
        }
      })
      let created: PrivateExportDownload
      try {
        created = await options.privateExportWriter.create({
          columns: appealExportColumns,
          filenameBase: `appeals-${mutation.occurredAt.toISOString().slice(0, 10)}`,
          format: input.format,
          generatedAt: mutation.occurredAt,
          rows: exportRows,
          sheetName: 'Звернення',
        })
      } catch (error) {
        if (error instanceof PrivateExportError) return failure('export-limit')
        throw error
      }
      await locked(async () => {
        await recordAudit(
          auditEvent(
            'appeals.exported',
            { type: 'export', id: created.objectId },
            mutation,
            { format: input.format, rowCount: rows.length },
          ),
        )
      })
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

    async listNotifications(input) {
      const rows = [...notifications.values()]
        .filter(
          (notification) =>
            (input.appealId === null ||
              notification.appealId === input.appealId) &&
            (input.states.length === 0 ||
              input.states.includes(notification.state)),
        )
        .sort(
          (left, right) =>
            right.createdAt.localeCompare(left.createdAt) ||
            left.id.localeCompare(right.id),
        )
      return countPage(
        rows.map((notification) => structuredClone(notification)),
        input.page,
        input.pageSize,
      )
    },

    async retryNotification(deliveryId, mutation) {
      return locked(async () => {
        const previous = notifications.get(deliveryId)
        if (!previous) {
          return failure('not-found')
        }
        if (previous.state !== 'failed' && previous.state !== 'cancelled') {
          return failure('invalid-state')
        }
        const updated: AppealNotificationDelivery = {
          ...previous,
          state: 'pending',
          nextAttemptAt: mutation.occurredAt.toISOString(),
          deliveredAt: null,
          lastErrorCode: null,
          updatedAt: mutation.occurredAt.toISOString(),
        }
        await recordAudit(
          auditEvent(
            'appeals.notification-retried',
            { type: 'notification', id: deliveryId },
            mutation,
          ),
        )
        notifications.set(deliveryId, updated)
        return ok(structuredClone(updated))
      })
    },

    listAuditEvents: () => structuredClone(auditEvents),
    listRetainedAppeals: () => [...appeals.values()].map(cloneRecord),
    snapshot: () => ({
      municipalityId: seed.municipalityId,
      numberSequence,
      workflowRevision,
      settings: structuredClone(settings),
      topics: [...topics.values()].map((topic) => structuredClone(topic)),
      statuses: [...statuses.values()].map((status) => structuredClone(status)),
      transitionRules: [...transitions.values()].map((transition) =>
        structuredClone(transition),
      ),
      appeals: [...appeals.values()].map(cloneRecord),
      members: [...members.values()].map((member) => structuredClone(member)),
      storedObjects: [...objects.values()].map((object) =>
        structuredClone(object),
      ),
      communityStructureUnits: [...units.values()].map((unit) =>
        structuredClone(unit),
      ),
      enterprises: [...enterprises.values()].map((enterprise) =>
        structuredClone(enterprise),
      ),
      documents: [...documents.values()].map((document) =>
        structuredClone(document),
      ),
      notifications: [...notifications.values()].map((notification) =>
        structuredClone(notification),
      ),
      hotline: structuredClone(seed.hotline),
    }),
  }
}
