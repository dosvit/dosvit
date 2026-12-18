import type {
  MunicipalityFeedbackAdminDetail,
  MunicipalityFeedbackAdminList,
  MunicipalityFeedbackAdminListInput,
  MunicipalityFeedbackAdminUpdate,
  MunicipalityFeedbackAttachment,
  MunicipalityFeedbackReceipt,
  MunicipalityFeedbackStatus,
  MunicipalityFeedbackSubmit,
  MunicipalityProfileRecord,
  MunicipalityProfileUpdate,
} from '@dosvit/contracts/municipality-profile'
import { emptyMunicipalityFeedbackCommentDocument } from '@dosvit/contracts/municipality-profile'
import type {
  TiptapBlockNode,
  TiptapDocument,
} from '@dosvit/contracts/rich-text'
import { maximumStoredObjectUploadBytes } from '@dosvit/contracts/stored-objects'

export type MunicipalityProfileActor = {
  readonly id: string
  readonly municipalityId: string
  readonly subject: string
  readonly organizationId: string
  readonly displayName: string | null
}

export type MunicipalityProfileMutation = {
  readonly actor: MunicipalityProfileActor
  readonly requestId: string
  readonly occurredAt: Date
}

export type MunicipalityFeedbackSubmission = {
  readonly requestId: string
  readonly occurredAt: Date
}

export type MunicipalityProfileAuditEvent = {
  readonly actor: MunicipalityProfileActor & { readonly kind: 'authenticated' }
  readonly requestId: string
  readonly featureKey: 'municipality-profile'
  readonly action:
    | 'municipality-profile.updated'
    | 'municipality-profile.feedback.updated'
  readonly target: {
    readonly type: 'municipality-profile' | 'municipality-feedback'
    readonly id: string
  }
  readonly details: {
    readonly status?: MunicipalityFeedbackStatus
  }
  readonly occurredAt: Date
}

export type MunicipalityProfileAuditWriter = {
  readonly append: (event: MunicipalityProfileAuditEvent) => Promise<unknown>
}

export type MunicipalityFeedbackStoredObject = {
  readonly id: string
  readonly ownerFeature: string
  readonly originalName: string
  readonly mediaType: string
  readonly sizeBytes: number
  readonly objectKey: string
  readonly state: 'pending' | 'ready' | 'retired' | 'deleted'
}

const feedbackAttachmentMediaTypes = new Set(['application/pdf', 'image/jpeg'])

export const areMunicipalityFeedbackObjectsAvailable = (
  objects: readonly {
    readonly mediaType: string
    readonly sizeBytes: number
  }[],
): boolean =>
  objects.every(
    (object) =>
      feedbackAttachmentMediaTypes.has(object.mediaType) &&
      object.sizeBytes >= 1 &&
      object.sizeBytes <= maximumStoredObjectUploadBytes,
  ) &&
  objects.reduce((total, object) => total + object.sizeBytes, 0) <=
    maximumStoredObjectUploadBytes

const commentBlockHasContent = (block: TiptapBlockNode): boolean => {
  if (block.type === 'paragraph' || block.type === 'heading') {
    return Boolean(
      block.content?.some(
        (node) => node.type === 'hardBreak' || node.text.trim().length > 0,
      ),
    )
  }
  if (block.type === 'blockquote') {
    return block.content.some(commentBlockHasContent)
  }
  if (block.type === 'bulletList' || block.type === 'orderedList') {
    return block.content.some((item) =>
      item.content.some(commentBlockHasContent),
    )
  }
  return block.type === 'horizontalRule'
}

export const municipalityFeedbackCommentHasContent = (
  document: TiptapDocument,
): boolean => document.content.some(commentBlockHasContent)

export type MunicipalityFeedbackAttachmentDescriptor =
  MunicipalityFeedbackAttachment & {
    readonly objectKey: string
  }

export type MunicipalityFeedbackRecord = MunicipalityFeedbackAdminDetail & {
  readonly submissionRequestId: string
  readonly attachmentDescriptors: readonly MunicipalityFeedbackAttachmentDescriptor[]
}

export type MunicipalityFeedbackSubmitResult =
  | {
      readonly kind: 'submitted'
      readonly receipt: MunicipalityFeedbackReceipt
    }
  | { readonly kind: 'attachment-unavailable' }

export type MunicipalityFeedbackUpdateResult =
  | {
      readonly kind: 'saved'
      readonly feedback: MunicipalityFeedbackAdminDetail
    }
  | { readonly kind: 'not-found' }

export type MunicipalityProfileRepository = {
  get(): Promise<MunicipalityProfileRecord | null>
  update(
    profile: MunicipalityProfileUpdate,
    mutation: MunicipalityProfileMutation,
  ): Promise<MunicipalityProfileRecord | null>
  submitFeedback(
    input: MunicipalityFeedbackSubmit,
    submission: MunicipalityFeedbackSubmission,
  ): Promise<MunicipalityFeedbackSubmitResult>
  listFeedback(
    input: MunicipalityFeedbackAdminListInput,
  ): Promise<MunicipalityFeedbackAdminList>
  findFeedback(id: string): Promise<MunicipalityFeedbackAdminDetail | null>
  updateFeedback(
    input: MunicipalityFeedbackAdminUpdate,
    mutation: MunicipalityProfileMutation,
  ): Promise<MunicipalityFeedbackUpdateResult>
  findFeedbackAttachment(
    id: string,
  ): Promise<MunicipalityFeedbackAttachmentDescriptor | null>
}

export type InMemoryMunicipalityProfileRepository =
  MunicipalityProfileRepository & {
    readonly listAuditEvents: () => readonly MunicipalityProfileAuditEvent[]
    readonly listFeedbackRecords: () => readonly MunicipalityFeedbackRecord[]
  }

export type MunicipalityProfileRepositorySeed = {
  readonly profile?: MunicipalityProfileRecord | null
  readonly feedback?: readonly MunicipalityFeedbackRecord[]
  readonly storedObjects?: readonly MunicipalityFeedbackStoredObject[]
}

export const createMunicipalityProfileUpdatedAuditEvent = (
  mutation: MunicipalityProfileMutation,
  municipalityId: string,
): MunicipalityProfileAuditEvent => ({
  actor: { kind: 'authenticated', ...mutation.actor },
  requestId: mutation.requestId,
  featureKey: 'municipality-profile',
  action: 'municipality-profile.updated',
  target: { type: 'municipality-profile', id: municipalityId },
  details: {},
  occurredAt: mutation.occurredAt,
})

export const createMunicipalityFeedbackUpdatedAuditEvent = (
  mutation: MunicipalityProfileMutation,
  feedbackId: string,
  status: MunicipalityFeedbackStatus,
): MunicipalityProfileAuditEvent => ({
  actor: { kind: 'authenticated', ...mutation.actor },
  requestId: mutation.requestId,
  featureKey: 'municipality-profile',
  action: 'municipality-profile.feedback.updated',
  target: { type: 'municipality-feedback', id: feedbackId },
  details: { status },
  occurredAt: mutation.occurredAt,
})

const copyProfile = (
  profile: MunicipalityProfileRecord,
): MunicipalityProfileRecord => structuredClone(profile)

const copyFeedback = (
  feedback: MunicipalityFeedbackRecord,
): MunicipalityFeedbackRecord => structuredClone(feedback)

const createProfileRelations = (
  input: MunicipalityProfileUpdate,
): Pick<MunicipalityProfileRecord, 'hotlineContacts' | 'officeHours'> => ({
  hotlineContacts: input.hotlineContacts.map((contact) => ({
    ...contact,
    id: contact.id ?? crypto.randomUUID(),
  })),
  officeHours: input.officeHours.map((entry) => ({
    ...entry,
    id: entry.id ?? crypto.randomUUID(),
  })),
})

const toAdminDetail = (
  record: MunicipalityFeedbackRecord,
): MunicipalityFeedbackAdminDetail => ({
  id: record.id,
  name: record.name,
  email: record.email,
  subject: record.subject,
  message: record.message,
  status: record.status,
  staffComment: record.staffComment,
  attachments: record.attachments.map((attachment) => ({ ...attachment })),
  submittedAt: record.submittedAt,
  updatedAt: record.updatedAt,
})

const includesFeedbackSearch = (
  record: MunicipalityFeedbackRecord,
  search: string | undefined,
): boolean => {
  const normalized = search?.trim().toLocaleLowerCase('uk-UA')
  if (!normalized) return true
  return [record.name, record.email, record.subject, record.message]
    .join(' ')
    .toLocaleLowerCase('uk-UA')
    .includes(normalized)
}

export const createInMemoryMunicipalityProfileRepository = (
  seed:
    | MunicipalityProfileRepositorySeed
    | MunicipalityProfileRecord
    | null = {},
  appendAuditEvent?: MunicipalityProfileAuditWriter['append'],
): InMemoryMunicipalityProfileRepository => {
  const normalizedSeed: MunicipalityProfileRepositorySeed =
    seed === null || 'municipalityId' in seed ? { profile: seed } : seed
  let storedProfile = normalizedSeed.profile
    ? copyProfile(normalizedSeed.profile)
    : null
  const feedback = new Map(
    (normalizedSeed.feedback ?? []).map((record) => [
      record.id,
      copyFeedback(record),
    ]),
  )
  const storedObjects = new Map(
    (normalizedSeed.storedObjects ?? []).map((object) => [
      object.id,
      structuredClone(object),
    ]),
  )
  const auditEvents: MunicipalityProfileAuditEvent[] = []

  return {
    async get() {
      return storedProfile ? copyProfile(storedProfile) : null
    },

    async update(input, mutation) {
      if (!storedProfile) return null
      const relations = createProfileRelations(input)
      const updatedProfile: MunicipalityProfileRecord = {
        ...storedProfile,
        ...input,
        ...relations,
        updatedAt: mutation.occurredAt.toISOString(),
      }
      const auditEvent = createMunicipalityProfileUpdatedAuditEvent(
        mutation,
        updatedProfile.municipalityId,
      )
      await appendAuditEvent?.(auditEvent)
      auditEvents.push(structuredClone(auditEvent))
      storedProfile = updatedProfile
      return copyProfile(updatedProfile)
    },

    async submitFeedback(input, submission) {
      const objects = input.attachmentObjectIds.map((id) =>
        storedObjects.get(id),
      )
      const availableObjects = objects.filter(
        (object): object is MunicipalityFeedbackStoredObject => Boolean(object),
      )
      const everyObjectAvailable =
        availableObjects.length === input.attachmentObjectIds.length &&
        areMunicipalityFeedbackObjectsAvailable(availableObjects) &&
        availableObjects.every(
          (object) =>
            object.ownerFeature === 'municipality-profile' &&
            object.state === 'ready',
        )
      if (!everyObjectAvailable) return { kind: 'attachment-unavailable' }

      const repeated = [...feedback.values()].find(
        (record) => record.submissionRequestId === submission.requestId,
      )
      if (repeated) {
        return {
          kind: 'submitted',
          receipt: { id: repeated.id, submittedAt: repeated.submittedAt },
        }
      }

      const id = crypto.randomUUID()
      const timestamp = submission.occurredAt.toISOString()
      const descriptors = availableObjects.map((object, sortOrder) => {
        return {
          id: crypto.randomUUID(),
          objectId: object.id,
          originalName: object.originalName,
          mediaType: object.mediaType,
          sizeBytes: object.sizeBytes,
          sortOrder,
          objectKey: object.objectKey,
        }
      })
      feedback.set(id, {
        id,
        name: input.name,
        email: input.email,
        subject: input.subject,
        message: input.message,
        status: 'new',
        staffComment: structuredClone(emptyMunicipalityFeedbackCommentDocument),
        attachments: descriptors.map(({ objectKey: _objectKey, ...item }) =>
          structuredClone(item),
        ),
        attachmentDescriptors: descriptors,
        submissionRequestId: submission.requestId,
        submittedAt: timestamp,
        updatedAt: timestamp,
      })
      return { kind: 'submitted', receipt: { id, submittedAt: timestamp } }
    },

    async listFeedback(input) {
      const all = [...feedback.values()]
      const filtered = all
        .filter(
          (record) =>
            (!input.status || record.status === input.status) &&
            includesFeedbackSearch(record, input.search),
        )
        .sort(
          (left, right) =>
            right.submittedAt.localeCompare(left.submittedAt) ||
            left.id.localeCompare(right.id),
        )
      const offset = (input.page - 1) * input.pageSize
      return {
        items: filtered
          .slice(offset, offset + input.pageSize)
          .map((record) => ({
            id: record.id,
            name: record.name,
            subject: record.subject,
            status: record.status,
            hasStaffComment: municipalityFeedbackCommentHasContent(
              record.staffComment,
            ),
            attachmentCount: record.attachments.length,
            submittedAt: record.submittedAt,
            updatedAt: record.updatedAt,
          })),
        page: input.page,
        pageSize: input.pageSize,
        total: filtered.length,
        newCount: all.filter(({ status }) => status === 'new').length,
      }
    },

    async findFeedback(id) {
      const record = feedback.get(id)
      return record ? toAdminDetail(record) : null
    },

    async updateFeedback(input, mutation) {
      const current = feedback.get(input.id)
      if (!current) return { kind: 'not-found' }
      const updated: MunicipalityFeedbackRecord = {
        ...current,
        status: input.status,
        staffComment: input.staffComment,
        updatedAt: mutation.occurredAt.toISOString(),
      }
      const auditEvent = createMunicipalityFeedbackUpdatedAuditEvent(
        mutation,
        input.id,
        input.status,
      )
      await appendAuditEvent?.(auditEvent)
      auditEvents.push(structuredClone(auditEvent))
      feedback.set(input.id, updated)
      return { kind: 'saved', feedback: toAdminDetail(updated) }
    },

    async findFeedbackAttachment(id) {
      for (const record of feedback.values()) {
        const attachment = record.attachmentDescriptors.find(
          (candidate) => candidate.id === id,
        )
        if (attachment) return structuredClone(attachment)
      }
      return null
    },

    listAuditEvents() {
      return structuredClone(auditEvents)
    },

    listFeedbackRecords() {
      return [...feedback.values()].map(copyFeedback)
    },
  }
}
