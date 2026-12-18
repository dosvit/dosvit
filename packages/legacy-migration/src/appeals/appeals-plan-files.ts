import type { LegacyRecordIdentity } from '../migration-model'
import type { AppealsPlannedObject, AppealsPlanRecord } from './appeals-model'
import { type AppealsIssues, appealsIdentity } from './appeals-plan-issues'
import type { VerifiedAppealsSourceExport } from './appeals-source'

type SourceRecords = VerifiedAppealsSourceExport['source']['records']
type SourceAppeal = SourceRecords['appeals'][number]
type TargetIdFor = (identity: LegacyRecordIdentity) => string
type FileRole = 'cover' | 'gallery' | 'video' | 'document'
type AcceptedMediaType =
  | 'image/jpeg'
  | 'image/png'
  | 'video/mp4'
  | 'application/pdf'

const targetIdentity = (
  entityType: string,
  legacyId: string,
): LegacyRecordIdentity => ({ entityType, legacyId })

const mediaExtension: Readonly<Record<AcceptedMediaType, string>> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'video/mp4': '.mp4',
  'application/pdf': '.pdf',
}

const fallbackMedia: Readonly<Record<FileRole, AcceptedMediaType>> = {
  cover: 'image/jpeg',
  gallery: 'image/jpeg',
  video: 'video/mp4',
  document: 'application/pdf',
}

const acceptsMedia = (
  role: FileRole,
  mediaType: string,
): mediaType is AcceptedMediaType =>
  role === 'cover' || role === 'gallery'
    ? mediaType === 'image/jpeg' || mediaType === 'image/png'
    : role === 'video'
      ? mediaType === 'video/mp4'
      : mediaType === 'application/pdf'

type Relation = {
  readonly relationId: string
  readonly fileId: string | null
  readonly title: string | null
  readonly role: FileRole
  readonly position: number
}

export type AppealsFilesPlanner = {
  readonly planFor: (appeal: SourceAppeal, appealTargetId: string) => void
  readonly finalize: () => void
  readonly objectRecords: readonly AppealsPlanRecord[]
  readonly fileRecords: readonly AppealsPlanRecord[]
  readonly objects: readonly AppealsPlannedObject[]
}

export const createAppealsFilesPlanner = (input: {
  readonly records: SourceRecords
  readonly municipalityId: string
  readonly targetIdFor: TargetIdFor
  readonly issues: AppealsIssues
}): AppealsFilesPlanner => {
  const objectRecords: AppealsPlanRecord[] = []
  const fileRecords: AppealsPlanRecord[] = []
  const objects: AppealsPlannedObject[] = []
  const plannedFiles = new Map<
    string,
    { readonly appealId: string; readonly role: FileRole }
  >()
  const usedAttachmentIds = new Set<string>()
  const usedFileIds = new Set<string>()

  const attachmentsFor = (
    appeal: SourceAppeal,
    role: Exclude<FileRole, 'cover'>,
    attachmentIds: readonly string[],
  ): Relation[] => {
    const seen = new Set<string>()
    const attachments = attachmentIds
      .map((attachmentId) => {
        if (seen.has(attachmentId)) {
          input.issues.add(appealsIdentity('appeal', appeal.id), {
            severity: 'blocker',
            code: 'invalid-file-relation',
            path: role,
            message: 'Appeals attachment relation appears more than once',
          })
          return null
        }
        seen.add(attachmentId)
        const matches = input.records.attachments.filter(
          ({ id }) => id === attachmentId,
        )
        const attachment = matches[0]
        if (matches.length !== 1 || !attachment) {
          input.issues.add(appealsIdentity('appeal', appeal.id), {
            severity: 'blocker',
            code: 'invalid-file-relation',
            path: role,
            message: 'Appeals attachment relation does not resolve to one row',
          })
          return null
        }
        usedAttachmentIds.add(attachment.id)
        return attachment
      })
      .filter(
        (value): value is SourceRecords['attachments'][number] =>
          value !== null,
      )
      .sort(
        (left, right) =>
          left.createdAt.localeCompare(right.createdAt) ||
          left.id.localeCompare(right.id),
      )
    return attachments.map((attachment, position) => ({
      relationId: attachment.id,
      fileId: attachment.fileId,
      title: attachment.title,
      role,
      position,
    }))
  }

  const planRelation = (
    appeal: SourceAppeal,
    appealTargetId: string,
    relation: Relation,
  ): void => {
    const matches = input.records.files.filter(
      ({ id }) => id === relation.fileId,
    )
    const file = matches[0]
    if (matches.length !== 1 || !file) {
      input.issues.add(appealsIdentity('appeal-file', relation.relationId), {
        severity: 'blocker',
        code: 'invalid-file-relation',
        path: 'fileId',
        message: 'Appeals File relation does not resolve to one row',
      })
      return
    }
    usedFileIds.add(file.id)
    if (!file.sourceObject) {
      input.issues.add(appealsIdentity('appeal-file', file.id), {
        severity: 'blocker',
        code: 'missing-object-evidence',
        path: 'sourceObject',
        message: 'Connected Appeals File lacks reviewed source bytes',
      })
      return
    }
    const acceptedMedia = acceptsMedia(relation.role, file.mimetype)
    if (!acceptedMedia) {
      input.issues.add(appealsIdentity('appeal-file', file.id), {
        severity: 'blocker',
        code: 'invalid-file-policy',
        path: 'mimetype',
        message: 'Connected Appeals File MIME type is not allowed for its role',
      })
    }
    if (
      file.sourceObject.byteSize < 1 ||
      file.sourceObject.byteSize > 10 * 1024 * 1024
    ) {
      input.issues.add(appealsIdentity('appeal-file', file.id), {
        severity: 'blocker',
        code: 'invalid-file-policy',
        path: 'byteSize',
        message: 'Connected Appeals File is outside the target size limit',
      })
    }
    const validFilename =
      file.filename.length > 0 &&
      file.filename.length <= 1_024 &&
      file.filename.trim() === file.filename
    const validTitle =
      relation.title === null ||
      (relation.title.length > 0 &&
        relation.title.length <= 300 &&
        relation.title.trim() === relation.title)
    if (!validFilename || !validTitle) {
      input.issues.add(appealsIdentity('appeal-file', file.id), {
        severity: 'blocker',
        code: 'invalid-file-policy',
        path: validFilename ? 'title' : 'filename',
        message: 'Connected Appeals File snapshot does not fit the target',
      })
    }
    if (
      file.legacySize !== null &&
      file.legacySize !== file.sourceObject.byteSize
    ) {
      input.issues.add(appealsIdentity('appeal-file', file.id), {
        severity: 'warning',
        code: 'invalid-file-policy',
        path: 'legacySize',
        message: 'Legacy File size differs from verified source bytes',
      })
    }
    const firstUse = plannedFiles.get(file.id)
    if (firstUse) {
      input.issues.add(appealsIdentity('appeal-file', file.id), {
        severity: 'blocker',
        code: 'invalid-file-relation',
        path: 'roles',
        message: 'One legacy File is connected to multiple Appeals roles',
      })
    }
    const mediaType: AcceptedMediaType = acceptsMedia(
      relation.role,
      file.mimetype,
    )
      ? file.mimetype
      : fallbackMedia[relation.role]
    const objectIdentity = targetIdentity('appeal-stored-object', file.id)
    const objectId = input.targetIdFor(objectIdentity)
    if (!firstUse) {
      plannedFiles.set(file.id, { appealId: appeal.id, role: relation.role })
      const objectKey = `originals/${input.municipalityId}/appeals/${objectId}${mediaExtension[mediaType]}`
      objects.push({
        source: {
          legacyFileId: file.id,
          legacyPath: file.path,
          ...file.sourceObject,
        },
        target: {
          municipalityId: input.municipalityId,
          objectId,
          objectKey,
          mediaType,
        },
      })
      objectRecords.push({
        identity: objectIdentity,
        value: {
          kind: 'stored-object',
          municipalityId: input.municipalityId,
          ownerFeature: 'appeals',
          objectKey,
          originalName: validFilename ? file.filename : 'invalid-legacy-file',
          mediaType,
          sizeBytes: file.sourceObject.byteSize,
          sha256: file.sourceObject.sha256,
          state: 'ready',
          createdAt: file.createdAt,
          readyAt: file.createdAt,
        },
      })
    }
    fileRecords.push({
      identity: targetIdentity(
        'appeal-file',
        `${appeal.id}:${relation.role}:${relation.relationId}`,
      ),
      value: {
        kind: 'file',
        appealId: appealTargetId,
        objectId,
        role: relation.role,
        title: validTitle ? relation.title : null,
        position: relation.position,
        originalName: validFilename ? file.filename : 'invalid-legacy-file',
        mediaType,
        byteSize: file.sourceObject.byteSize,
      },
    })
  }

  const planFor = (appeal: SourceAppeal, appealTargetId: string): void => {
    const relations: Relation[] = appeal.photoFileId
      ? [
          {
            relationId: appeal.photoFileId,
            fileId: appeal.photoFileId,
            title: null,
            role: 'cover',
            position: 0,
          },
        ]
      : []
    relations.push(
      ...attachmentsFor(appeal, 'gallery', appeal.galleryAttachmentIds),
      ...attachmentsFor(appeal, 'video', appeal.videoAttachmentIds),
      ...attachmentsFor(appeal, 'document', appeal.attachmentIds),
    )
    if (relations.length > 5) {
      input.issues.add(appealsIdentity('appeal', appeal.id), {
        severity: 'blocker',
        code: 'invalid-file-policy',
        path: 'files',
        message: 'Legacy Appeal exceeds the target five-object limit',
      })
    }
    for (const relation of relations) {
      planRelation(appeal, appealTargetId, relation)
    }
  }

  const finalize = (): void => {
    for (const attachment of input.records.attachments) {
      if (!usedAttachmentIds.has(attachment.id)) {
        input.issues.add(appealsIdentity('attachment', attachment.id), {
          severity: 'warning',
          code: 'orphan-source-row',
          path: 'appeal',
          message: 'Legacy Appeals Attachment is not connected to an Appeal',
        })
      }
    }
    for (const file of input.records.files) {
      if (!usedFileIds.has(file.id)) {
        input.issues.add(appealsIdentity('file', file.id), {
          severity: 'warning',
          code: 'orphan-source-row',
          path: 'appeal',
          message: 'Legacy Appeals File is not connected to an Appeal',
        })
      }
    }
  }

  return { planFor, finalize, objectRecords, fileRecords, objects }
}
