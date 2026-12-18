import type {
  DocumentAdminDetail,
  DocumentFileRelationWrite,
  DocumentWrite,
} from '@dosvit/contracts/documents'
import type { ReadyStoredObject } from '@dosvit/contracts/stored-objects'

export const createEmptyDocument = (): DocumentWrite => ({
  number: null,
  title: '',
  typeId: '',
  businessStatusId: '',
  categoryId: null,
  tagIds: [],
  keywordIds: [],
  sessionId: null,
  convocationId: null,
  responsibleUnitId: null,
  publicationDate: new Date().toISOString().slice(0, 10),
  acceptedOn: null,
  expiresOn: null,
  files: [],
  relatedDocumentIds: [],
})

export const documentDetailToWrite = (
  document: DocumentAdminDetail,
): DocumentWrite => ({
  number: document.number,
  title: document.title,
  typeId: document.type.id,
  businessStatusId: document.businessStatus.id,
  categoryId: document.category?.id ?? null,
  tagIds: document.tags.map((tag) => tag.id),
  keywordIds: document.keywords.map((keyword) => keyword.id),
  sessionId: document.session?.id ?? null,
  convocationId: document.convocation?.id ?? null,
  responsibleUnitId: document.responsibleUnitId,
  publicationDate: document.publicationDate,
  acceptedOn: document.acceptedOn,
  expiresOn: document.expiresOn,
  files: document.files.map((file) => ({
    id: file.id,
    objectId: file.object?.id ?? null,
    role: file.role,
    title: file.title,
    sortOrder: file.sortOrder,
  })),
  relatedDocumentIds: document.related.map((related) => related.id),
})

const nextFileSortOrder = (
  files: readonly DocumentFileRelationWrite[],
): number => {
  const currentMaximum = files.reduce(
    (maximum, file) => Math.max(maximum, file.sortOrder),
    -10,
  )
  return Math.min(1_000_000, currentMaximum + 10)
}

/**
 * Adds an uploaded object without rebuilding the relation array. Uploading a
 * new main file updates the one existing main relation in place; attachments
 * and every unrelated relation remain untouched.
 */
export const attachUploadedDocumentFile = (
  document: DocumentWrite,
  object: ReadyStoredObject,
  role: DocumentFileRelationWrite['role'],
): DocumentWrite => {
  const existingMainIndex =
    role === 'main'
      ? document.files.findIndex((file) => file.role === 'main')
      : -1

  if (existingMainIndex >= 0) {
    return {
      ...document,
      files: document.files.map((file, index) =>
        index === existingMainIndex
          ? {
              ...file,
              objectId: object.id,
              title: file.title ?? object.originalName,
            }
          : { ...file },
      ),
    }
  }

  if (document.files.length >= 10) {
    throw new Error('A document can contain at most ten file relations.')
  }

  return {
    ...document,
    files: [
      ...document.files.map((file) => ({ ...file })),
      {
        objectId: object.id,
        role,
        title: object.originalName,
        sortOrder: nextFileSortOrder(document.files),
      },
    ],
  }
}
