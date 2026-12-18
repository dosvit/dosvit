import {
  emptyPetitionDocument,
  type PetitionAdminDetail,
  type PetitionCreateMine,
  type PetitionUpdateContent,
} from '@dosvit/contracts/petitions'

export const createEmptyPetition = (categoryId = ''): PetitionCreateMine => ({
  title: '',
  categoryId,
  body: structuredClone(emptyPetitionDocument),
  coverObjectId: null,
  gallery: [],
  documents: [],
})

export const petitionDetailToContent = (
  petition: PetitionAdminDetail,
): Omit<PetitionUpdateContent, 'id' | 'expectedRevision'> => ({
  title: petition.title,
  categoryId: petition.category.id,
  body: structuredClone(petition.body),
  coverObjectId: petition.media.cover?.objectId ?? null,
  gallery: petition.media.gallery.map(({ objectId, title, position }) => ({
    objectId,
    title,
    position,
  })),
  documents: petition.media.documents.map(({ objectId, title, position }) => ({
    objectId,
    title,
    position,
  })),
})

export const appendPetitionFile = (
  draft: PetitionCreateMine,
  objectId: string,
  role: 'cover' | 'gallery' | 'document',
  title: string | null,
): void => {
  if (role === 'cover') {
    draft.coverObjectId = objectId
    return
  }
  const target = role === 'gallery' ? draft.gallery : draft.documents
  target.push({ objectId, title, position: target.length * 10 })
}
