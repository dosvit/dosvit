import type { BudgetSimulatorSourceExport } from '../budget-simulator/budget-simulator-source'
import type { LinksSourceExport } from '../links/links-source'
import type { StaticPagesSourceExport } from '../static-pages/static-pages-source'
import { archivedFileFields } from './archived-objects'
import type { ArchivedObject, FeaturePlan } from './transfer-model'
import { objectCoordinateKey, TransferError } from './transfer-model'

export const nativeFeatureRecords = (
  feature: FeaturePlan['feature'],
  verifiedSource: unknown,
  objects: ArchivedObject[],
): Record<string, readonly unknown[]> | undefined => {
  if (feature === 'budget-simulator') {
    const { records } = verifiedSource as BudgetSimulatorSourceExport
    return { Iframe: records.iframes }
  }
  if (feature === 'links') {
    const { records } = verifiedSource as LinksSourceExport
    const translationsById = new Map(
      records.translations.map((item) => [item.id, item] as const),
    )
    const translationsByLink = new Map<
      string,
      LinksSourceExport['records']['translations'][number][]
    >()
    for (const { linkId, translationId } of records.relations) {
      const translation = translationsById.get(translationId)
      if (!translation) continue
      const translations = translationsByLink.get(linkId) ?? []
      translations.push(translation)
      translationsByLink.set(linkId, translations)
    }
    return {
      Link: records.links.map((link) => ({
        ...link,
        translations: translationsByLink.get(link.id) ?? [],
      })),
      LinkTranslation: records.translations,
    }
  }
  if (feature === 'static-pages') {
    const { records } = verifiedSource as StaticPagesSourceExport
    const archived = new Map(
      objects.map((object) => [objectCoordinateKey(object), object]),
    )
    const files = records.files.map(({ sourceObject, ...file }) => {
      const object = archived.get(objectCoordinateKey(sourceObject))
      if (!object)
        throw new TransferError(
          'A Static Pages attachment is missing from the archive',
        )
      return { ...file, ...archivedFileFields(object) }
    })
    const byFileId = new Map(files.map((item) => [item.id, item]))
    const galleryItems = records.galleryItems.map(
      ({ galleryId: _galleryId, imageFileId, ...item }) => ({
        ...item,
        image: imageFileId ? (byFileId.get(imageFileId) ?? null) : null,
      }),
    )
    const byGalleryItemId = new Map(galleryItems.map((item) => [item.id, item]))
    const galleries = records.galleries.map(
      ({ pageId: _pageId, itemIds, ...gallery }) => ({
        ...gallery,
        items: itemIds.map((id) => byGalleryItemId.get(id)),
      }),
    )
    const byGalleryId = new Map(galleries.map((item) => [item.id, item]))
    const documents = records.documents.map(
      ({ pageId: _pageId, fileId, ...document }) => ({
        ...document,
        file: fileId ? (byFileId.get(fileId) ?? null) : null,
      }),
    )
    const byDocumentId = new Map(documents.map((item) => [item.id, item]))
    const pagesByGroup = new Map<string, { type: 'StaticPage'; id: string }[]>()
    const pages = records.pages.map(
      ({ groupId, galleryId, documentIds, ...page }) => {
        if (groupId) {
          const groupPages = pagesByGroup.get(groupId) ?? []
          groupPages.push({ type: 'StaticPage', id: page.id })
          pagesByGroup.set(groupId, groupPages)
        }
        return {
          ...page,
          group: groupId ? { type: 'Group', id: groupId } : null,
          gallery: galleryId ? (byGalleryId.get(galleryId) ?? null) : null,
          documents: documentIds.map((id) => byDocumentId.get(id)),
        }
      },
    )
    return {
      StaticPage: pages,
      Group: records.groups.map((group) => ({
        ...group,
        pages: pagesByGroup.get(group.id) ?? [],
      })),
      Gallery: galleries,
      GalleryItem: galleryItems,
      Document: documents,
    }
  }
  return undefined
}
