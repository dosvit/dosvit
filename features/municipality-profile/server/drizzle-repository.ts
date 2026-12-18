import type {
  MunicipalityFeedbackAdminDetail,
  MunicipalityFeedbackAttachment,
  MunicipalityProfileRecord,
  MunicipalityProfileUpdate,
} from '@dosvit/contracts/municipality-profile'
import {
  emptyMunicipalityFeedbackCommentDocument,
  municipalityFeedbackCommentSchema,
} from '@dosvit/contracts/municipality-profile'
import { storedObjects } from '@dosvit/stored-objects/schema'
import { and, asc, count, desc, eq, ilike, inArray, or } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'

import {
  areMunicipalityFeedbackObjectsAvailable,
  createMunicipalityFeedbackUpdatedAuditEvent,
  createMunicipalityProfileUpdatedAuditEvent,
  type MunicipalityFeedbackAttachmentDescriptor,
  type MunicipalityProfileAuditWriter,
  type MunicipalityProfileRepository,
  municipalityFeedbackCommentHasContent,
} from './repository'
import {
  municipalityFeedback,
  municipalityFeedbackAttachments,
  municipalityHotlineContacts,
  municipalityOfficeHours,
  municipalityProfiles,
} from './schema'

type StoredProfile = typeof municipalityProfiles.$inferSelect
type StoredFeedback = typeof municipalityFeedback.$inferSelect

const profileFromRows = (
  profile: StoredProfile,
  hotlineContacts: readonly (typeof municipalityHotlineContacts.$inferSelect)[],
  officeHours: readonly (typeof municipalityOfficeHours.$inferSelect)[],
): MunicipalityProfileRecord => ({
  municipalityId: profile.municipalityId,
  name: profile.name,
  shortName: profile.shortName,
  description: profile.description,
  email: profile.email,
  phone: profile.phone,
  addressLine: profile.addressLine,
  latitude: Number(profile.latitude),
  longitude: Number(profile.longitude),
  regionName: profile.regionName,
  administrativeCenterName: profile.administrativeCenterName,
  edrpou: profile.edrpou,
  koatuu: profile.koatuu,
  contactsTitle: profile.contactsTitle,
  contactsEnabled: profile.contactsEnabled,
  hotlineDescription: profile.hotlineDescription,
  hotlineContacts: hotlineContacts.map((contact) => ({
    id: contact.id,
    phone: contact.phone,
    comment: contact.comment,
    sortOrder: contact.sortOrder,
  })),
  officeHours: officeHours.map((entry) => ({
    id: entry.id,
    days: entry.days,
    workHours: entry.workHours,
    breakHours: entry.breakHours,
    sortOrder: entry.sortOrder,
  })),
  socialLinks: {
    facebook: profile.facebookUrl,
    twitter: profile.twitterUrl,
    youtube: profile.youtubeUrl,
    instagram: profile.instagramUrl,
  },
  createdAt: profile.createdAt.toISOString(),
  updatedAt: profile.updatedAt.toISOString(),
})

const feedbackFromRow = (
  row: StoredFeedback,
  attachments: readonly MunicipalityFeedbackAttachment[],
): MunicipalityFeedbackAdminDetail => ({
  id: row.id,
  name: row.name,
  email: row.email,
  subject: row.subject,
  message: row.message,
  status: row.status,
  staffComment: municipalityFeedbackCommentSchema.parse(row.staffComment),
  attachments: attachments.map((attachment) => ({ ...attachment })),
  submittedAt: row.submittedAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
})

const profileUpdateColumns = (input: MunicipalityProfileUpdate) => ({
  name: input.name,
  shortName: input.shortName,
  description: input.description,
  email: input.email,
  phone: input.phone,
  addressLine: input.addressLine,
  latitude: String(input.latitude),
  longitude: String(input.longitude),
  regionName: input.regionName,
  administrativeCenterName: input.administrativeCenterName,
  edrpou: input.edrpou,
  koatuu: input.koatuu,
  contactsTitle: input.contactsTitle,
  contactsEnabled: input.contactsEnabled,
  hotlineDescription: input.hotlineDescription,
  facebookUrl: input.socialLinks.facebook,
  twitterUrl: input.socialLinks.twitter,
  youtubeUrl: input.socialLinks.youtube,
  instagramUrl: input.socialLinks.instagram,
})

/**
 * The adapter is permanently bound to the selected municipality database and
 * replaces ordered contact/schedule children in the same audited transaction.
 */
export const createDrizzleMunicipalityProfileRepository = <
  Schema extends Record<string, unknown>,
>(
  database: NodePgDatabase<Schema>,
  municipalityId: string,
  createAuditWriter: (
    transaction: Parameters<Parameters<typeof database.transaction>[0]>[0],
  ) => MunicipalityProfileAuditWriter,
): MunicipalityProfileRepository => {
  const loadProfile = async (): Promise<MunicipalityProfileRecord | null> => {
    const [profiles, contacts, schedule] = await Promise.all([
      database
        .select()
        .from(municipalityProfiles)
        .where(eq(municipalityProfiles.municipalityId, municipalityId))
        .limit(1),
      database
        .select()
        .from(municipalityHotlineContacts)
        .where(eq(municipalityHotlineContacts.municipalityId, municipalityId))
        .orderBy(
          asc(municipalityHotlineContacts.sortOrder),
          asc(municipalityHotlineContacts.id),
        ),
      database
        .select()
        .from(municipalityOfficeHours)
        .where(eq(municipalityOfficeHours.municipalityId, municipalityId))
        .orderBy(
          asc(municipalityOfficeHours.sortOrder),
          asc(municipalityOfficeHours.id),
        ),
    ])
    const profile = profiles[0]
    return profile ? profileFromRows(profile, contacts, schedule) : null
  }

  const loadAttachments = async (
    feedbackId: string,
  ): Promise<MunicipalityFeedbackAttachmentDescriptor[]> => {
    const rows = await database
      .select({
        id: municipalityFeedbackAttachments.id,
        objectId: municipalityFeedbackAttachments.storedObjectId,
        originalName: storedObjects.originalName,
        mediaType: storedObjects.mediaType,
        sizeBytes: storedObjects.sizeBytes,
        sortOrder: municipalityFeedbackAttachments.sortOrder,
        objectKey: storedObjects.objectKey,
      })
      .from(municipalityFeedbackAttachments)
      .innerJoin(
        storedObjects,
        eq(storedObjects.id, municipalityFeedbackAttachments.storedObjectId),
      )
      .where(eq(municipalityFeedbackAttachments.feedbackId, feedbackId))
      .orderBy(
        asc(municipalityFeedbackAttachments.sortOrder),
        asc(municipalityFeedbackAttachments.id),
      )
    return rows
  }

  return {
    get: loadProfile,

    async update(input, mutation) {
      return database.transaction(async (transaction) => {
        const [profile] = await transaction
          .update(municipalityProfiles)
          .set({
            ...profileUpdateColumns(input),
            updatedAt: mutation.occurredAt,
          })
          .where(eq(municipalityProfiles.municipalityId, municipalityId))
          .returning()
        if (!profile) return null

        await transaction
          .delete(municipalityHotlineContacts)
          .where(eq(municipalityHotlineContacts.municipalityId, municipalityId))
        await transaction
          .delete(municipalityOfficeHours)
          .where(eq(municipalityOfficeHours.municipalityId, municipalityId))

        const contacts = input.hotlineContacts.map((contact) => ({
          id: contact.id ?? crypto.randomUUID(),
          municipalityId,
          phone: contact.phone,
          comment: contact.comment,
          sortOrder: contact.sortOrder,
          createdAt: mutation.occurredAt,
          updatedAt: mutation.occurredAt,
        }))
        const schedule = input.officeHours.map((entry) => ({
          id: entry.id ?? crypto.randomUUID(),
          municipalityId,
          days: entry.days,
          workHours: entry.workHours,
          breakHours: entry.breakHours,
          sortOrder: entry.sortOrder,
          createdAt: mutation.occurredAt,
          updatedAt: mutation.occurredAt,
        }))
        if (contacts.length > 0) {
          await transaction.insert(municipalityHotlineContacts).values(contacts)
        }
        if (schedule.length > 0) {
          await transaction.insert(municipalityOfficeHours).values(schedule)
        }
        await createAuditWriter(transaction).append(
          createMunicipalityProfileUpdatedAuditEvent(mutation, municipalityId),
        )
        return profileFromRows(profile, contacts, schedule)
      })
    },

    async submitFeedback(input, submission) {
      return database.transaction(async (transaction) => {
        const [repeated] = await transaction
          .select({
            id: municipalityFeedback.id,
            submittedAt: municipalityFeedback.submittedAt,
          })
          .from(municipalityFeedback)
          .where(
            eq(municipalityFeedback.submissionRequestId, submission.requestId),
          )
          .limit(1)
        if (repeated) {
          return {
            kind: 'submitted' as const,
            receipt: {
              id: repeated.id,
              submittedAt: repeated.submittedAt.toISOString(),
            },
          }
        }

        const objects =
          input.attachmentObjectIds.length === 0
            ? []
            : await transaction
                .select({
                  id: storedObjects.id,
                  mediaType: storedObjects.mediaType,
                  sizeBytes: storedObjects.sizeBytes,
                })
                .from(storedObjects)
                .where(
                  and(
                    inArray(storedObjects.id, input.attachmentObjectIds),
                    eq(storedObjects.municipalityId, municipalityId),
                    eq(storedObjects.ownerFeature, 'municipality-profile'),
                    eq(storedObjects.state, 'ready'),
                  ),
                )
                .for('update')
        const availableIds = new Set(objects.map(({ id }) => id))
        if (
          input.attachmentObjectIds.some((id) => !availableIds.has(id)) ||
          !areMunicipalityFeedbackObjectsAvailable(objects)
        ) {
          return { kind: 'attachment-unavailable' as const }
        }

        const alreadyAttached =
          input.attachmentObjectIds.length === 0
            ? []
            : await transaction
                .select({ id: municipalityFeedbackAttachments.id })
                .from(municipalityFeedbackAttachments)
                .where(
                  inArray(
                    municipalityFeedbackAttachments.storedObjectId,
                    input.attachmentObjectIds,
                  ),
                )
                .limit(1)
        if (alreadyAttached.length > 0) {
          return { kind: 'attachment-unavailable' as const }
        }

        const id = crypto.randomUUID()
        const [created] = await transaction
          .insert(municipalityFeedback)
          .values({
            id,
            name: input.name,
            email: input.email,
            subject: input.subject,
            message: input.message,
            status: 'new',
            staffComment: emptyMunicipalityFeedbackCommentDocument,
            submissionRequestId: submission.requestId,
            submittedAt: submission.occurredAt,
            updatedAt: submission.occurredAt,
          })
          .onConflictDoNothing({
            target: municipalityFeedback.submissionRequestId,
          })
          .returning({
            id: municipalityFeedback.id,
            submittedAt: municipalityFeedback.submittedAt,
          })
        if (!created) {
          const [concurrent] = await transaction
            .select({
              id: municipalityFeedback.id,
              submittedAt: municipalityFeedback.submittedAt,
            })
            .from(municipalityFeedback)
            .where(
              eq(
                municipalityFeedback.submissionRequestId,
                submission.requestId,
              ),
            )
            .limit(1)
          if (!concurrent) {
            throw new Error('Feedback idempotency conflict returned no row')
          }
          return {
            kind: 'submitted' as const,
            receipt: {
              id: concurrent.id,
              submittedAt: concurrent.submittedAt.toISOString(),
            },
          }
        }

        if (input.attachmentObjectIds.length > 0) {
          await transaction.insert(municipalityFeedbackAttachments).values(
            input.attachmentObjectIds.map((storedObjectId, sortOrder) => ({
              id: crypto.randomUUID(),
              feedbackId: id,
              storedObjectId,
              sortOrder,
              createdAt: submission.occurredAt,
            })),
          )
        }
        return {
          kind: 'submitted' as const,
          receipt: {
            id: created.id,
            submittedAt: created.submittedAt.toISOString(),
          },
        }
      })
    },

    async listFeedback(input) {
      const conditions = []
      if (input.status) {
        conditions.push(eq(municipalityFeedback.status, input.status))
      }
      const search = input.search?.trim()
      if (search) {
        const query = `%${search}%`
        const searchCondition = or(
          ilike(municipalityFeedback.name, query),
          ilike(municipalityFeedback.email, query),
          ilike(municipalityFeedback.subject, query),
          ilike(municipalityFeedback.message, query),
        )
        if (searchCondition) conditions.push(searchCondition)
      }
      const where = conditions.length > 0 ? and(...conditions) : undefined
      const offset = (input.page - 1) * input.pageSize
      const [rows, totals, newTotals] = await Promise.all([
        database
          .select()
          .from(municipalityFeedback)
          .where(where)
          .orderBy(
            desc(municipalityFeedback.submittedAt),
            asc(municipalityFeedback.id),
          )
          .limit(input.pageSize)
          .offset(offset),
        database
          .select({ value: count() })
          .from(municipalityFeedback)
          .where(where),
        database
          .select({ value: count() })
          .from(municipalityFeedback)
          .where(eq(municipalityFeedback.status, 'new')),
      ])
      const ids = rows.map(({ id }) => id)
      const attachmentRows =
        ids.length === 0
          ? []
          : await database
              .select({
                feedbackId: municipalityFeedbackAttachments.feedbackId,
                value: count(),
              })
              .from(municipalityFeedbackAttachments)
              .where(inArray(municipalityFeedbackAttachments.feedbackId, ids))
              .groupBy(municipalityFeedbackAttachments.feedbackId)
      const attachmentCounts = new Map(
        attachmentRows.map(({ feedbackId, value }) => [feedbackId, value]),
      )
      return {
        items: rows.map((row) => ({
          id: row.id,
          name: row.name,
          subject: row.subject,
          status: row.status,
          hasStaffComment: municipalityFeedbackCommentHasContent(
            municipalityFeedbackCommentSchema.parse(row.staffComment),
          ),
          attachmentCount: attachmentCounts.get(row.id) ?? 0,
          submittedAt: row.submittedAt.toISOString(),
          updatedAt: row.updatedAt.toISOString(),
        })),
        page: input.page,
        pageSize: input.pageSize,
        total: totals[0]?.value ?? 0,
        newCount: newTotals[0]?.value ?? 0,
      }
    },

    async findFeedback(id) {
      const [row] = await database
        .select()
        .from(municipalityFeedback)
        .where(eq(municipalityFeedback.id, id))
        .limit(1)
      if (!row) return null
      const descriptors = await loadAttachments(id)
      const attachments = descriptors.map(
        ({ objectKey: _objectKey, ...attachment }) => attachment,
      )
      return feedbackFromRow(row, attachments)
    },

    async updateFeedback(input, mutation) {
      return database.transaction(async (transaction) => {
        const [row] = await transaction
          .update(municipalityFeedback)
          .set({
            status: input.status,
            staffComment: input.staffComment,
            updatedAt: mutation.occurredAt,
          })
          .where(eq(municipalityFeedback.id, input.id))
          .returning()
        if (!row) return { kind: 'not-found' as const }
        await createAuditWriter(transaction).append(
          createMunicipalityFeedbackUpdatedAuditEvent(
            mutation,
            input.id,
            input.status,
          ),
        )
        const descriptors = await transaction
          .select({
            id: municipalityFeedbackAttachments.id,
            objectId: municipalityFeedbackAttachments.storedObjectId,
            originalName: storedObjects.originalName,
            mediaType: storedObjects.mediaType,
            sizeBytes: storedObjects.sizeBytes,
            sortOrder: municipalityFeedbackAttachments.sortOrder,
          })
          .from(municipalityFeedbackAttachments)
          .innerJoin(
            storedObjects,
            eq(
              storedObjects.id,
              municipalityFeedbackAttachments.storedObjectId,
            ),
          )
          .where(eq(municipalityFeedbackAttachments.feedbackId, input.id))
          .orderBy(asc(municipalityFeedbackAttachments.sortOrder))
        return {
          kind: 'saved' as const,
          feedback: feedbackFromRow(row, descriptors),
        }
      })
    },

    async findFeedbackAttachment(id) {
      const [row] = await database
        .select({
          id: municipalityFeedbackAttachments.id,
          objectId: municipalityFeedbackAttachments.storedObjectId,
          originalName: storedObjects.originalName,
          mediaType: storedObjects.mediaType,
          sizeBytes: storedObjects.sizeBytes,
          sortOrder: municipalityFeedbackAttachments.sortOrder,
          objectKey: storedObjects.objectKey,
        })
        .from(municipalityFeedbackAttachments)
        .innerJoin(
          municipalityFeedback,
          eq(
            municipalityFeedback.id,
            municipalityFeedbackAttachments.feedbackId,
          ),
        )
        .innerJoin(
          storedObjects,
          eq(storedObjects.id, municipalityFeedbackAttachments.storedObjectId),
        )
        .where(
          and(
            eq(municipalityFeedbackAttachments.id, id),
            eq(storedObjects.municipalityId, municipalityId),
            eq(storedObjects.ownerFeature, 'municipality-profile'),
            eq(storedObjects.state, 'ready'),
          ),
        )
        .limit(1)
      return row ?? null
    },
  }
}
