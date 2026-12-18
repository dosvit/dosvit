import { staticPageSlugSchema } from '@dosvit/contracts/static-pages'
import { createOriginalObjectKey } from '@dosvit/storage/object-key'
import { z } from 'zod'

import { checksumJson } from '../canonical-json'
import type { JsonValue, LegacyRecordIdentity } from '../migration-model'
import type {
  StaticPagesIssue,
  StaticPagesMigrationValue,
  StaticPagesPlan,
  StaticPagesPlannedObject,
  StaticPagesPlanRecord,
  StaticPagesSourceVersion,
} from './static-pages-model'
import { convertLegacyStaticPageHtml } from './static-pages-rich-text'
import type {
  LegacyStaticPage,
  LegacyStaticPageGroup,
  StaticPagesSourceExport,
} from './static-pages-source'

type TargetIdFor = (identity: LegacyRecordIdentity) => string

const titleSchema = z.string().trim().min(1).max(200)
const iconSchema = z.string().trim().min(1).max(80).nullable()
const sortSchema = z.number().int().min(0).max(1_000_000)
const relationTextSchema = z.string().trim().min(1).max(400)
const originalNameSchema = z.string().min(1).max(1_024)
const mediaTypeSchema = z
  .string()
  .max(255)
  .regex(/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/iu)
const extensionSchema = z.string().regex(/^[a-z0-9]{1,10}$/u)

const sourceAdapters: Readonly<
  Record<
    StaticPagesSourceVersion,
    {
      readonly databaseSchema: 'prisma1-static-pages-v2.1'
      readonly menuInvariantEvidence: string
    }
  >
> = {
  '2.1.0-beta.9': {
    databaseSchema: 'prisma1-static-pages-v2.1',
    menuInvariantEvidence:
      'beta.9 did not enforce the three-page menu limit during create',
  },
  '2.1.0-beta.10': {
    databaseSchema: 'prisma1-static-pages-v2.1',
    menuInvariantEvidence:
      'beta.10 added non-transactional create/update menu checks',
  },
}

const asJsonValue = (value: unknown): JsonValue => value as JsonValue

const compareLegacyIds = (
  left: { readonly id: string },
  right: { readonly id: string },
): number => left.id.localeCompare(right.id)

const addIssue = (
  issues: StaticPagesIssue[],
  value: StaticPagesIssue,
): void => {
  issues.push(value)
}

const exactUkrainianTranslation = <
  Translation extends {
    readonly id: string
    readonly lang: string
  },
>(
  translations: readonly Translation[],
  issues: StaticPagesIssue[],
  entityType: string,
  legacyId: string,
  path: string,
): Translation | null => {
  const ukrainian = translations.filter(({ lang }) => lang === 'uk')
  if (ukrainian.length !== 1 || translations.length !== 1) {
    addIssue(issues, {
      severity: 'blocker',
      code: 'invalid-ukrainian-translation',
      entityType,
      legacyId,
      path,
      message:
        'Exactly one Ukrainian translation and no unmapped locales are required',
    })
    return null
  }
  return ukrainian[0] ?? null
}

const normalizeNullableBoolean = (
  value: boolean | null,
  issues: StaticPagesIssue[],
  entityType: string,
  legacyId: string,
  path: string,
): boolean => {
  if (value === null) {
    addIssue(issues, {
      severity: 'warning',
      code: 'nullable-legacy-value-normalized',
      entityType,
      legacyId,
      path,
      message:
        'Legacy nullable Boolean is normalized to false, matching legacy visibility behavior',
    })
  }
  return value === true
}

const normalizeNullableSort = (
  value: number | null,
  issues: StaticPagesIssue[],
  entityType: string,
  legacyId: string,
  path: string,
): number | null => {
  if (value === null) {
    addIssue(issues, {
      severity: 'warning',
      code: 'nullable-legacy-value-normalized',
      entityType,
      legacyId,
      path,
      message: 'Legacy nullable sort is normalized to zero',
    })
    return 0
  }
  if (!sortSchema.safeParse(value).success) {
    addIssue(issues, {
      severity: 'blocker',
      code: 'invalid-target-value',
      entityType,
      legacyId,
      path,
      message: 'Legacy sort cannot be represented by the target schema',
    })
    return null
  }
  return value
}

const targetTextValuesAreValid = (
  input: {
    readonly slug: string
    readonly title: string
    readonly menuIcon: string | null
  },
  issues: StaticPagesIssue[],
  entityType: string,
  legacyId: string,
  path: string,
): boolean => {
  let valid = true
  for (const [field, original, result] of [
    ['slug', input.slug, staticPageSlugSchema.safeParse(input.slug)],
    ['title', input.title, titleSchema.safeParse(input.title)],
    ['menuIcon', input.menuIcon, iconSchema.safeParse(input.menuIcon)],
  ] as const) {
    if (!result.success || result.data !== original) {
      valid = false
      addIssue(issues, {
        severity: 'blocker',
        code: 'invalid-target-value',
        entityType,
        legacyId,
        path: `${path}.${field}`,
        message: `Legacy ${field} is not already in the target's canonical form`,
      })
    }
  }
  return valid
}

const detectDuplicateIds = (
  records: readonly { readonly id: string }[],
  issues: StaticPagesIssue[],
  entityType: string,
  path: string,
): void => {
  const seen = new Set<string>()
  for (const record of records) {
    if (seen.has(record.id)) {
      addIssue(issues, {
        severity: 'blocker',
        code: 'duplicate-source-identity',
        entityType,
        legacyId: record.id,
        path,
        message: 'Legacy export contains a duplicate identity',
      })
    }
    seen.add(record.id)
  }
}

const detectDuplicateSlugs = (
  records: readonly {
    readonly id: string
    readonly slug: string
  }[],
  issues: StaticPagesIssue[],
  entityType: string,
  path: string,
): void => {
  const bySlug = new Map<string, string>()
  for (const record of records) {
    const previous = bySlug.get(record.slug)
    if (previous) {
      addIssue(issues, {
        severity: 'blocker',
        code: 'duplicate-slug',
        entityType,
        legacyId: record.id,
        path,
        message: `Legacy slug duplicates another ${entityType} record (${previous})`,
      })
    } else {
      bySlug.set(record.slug, record.id)
    }
  }
}

const buildGroupRecord = (
  group: LegacyStaticPageGroup,
  issues: StaticPagesIssue[],
): StaticPagesPlanRecord | null => {
  const translation = exactUkrainianTranslation(
    group.translations,
    issues,
    'static-page-group',
    group.id,
    `records.groups.${group.id}.translations`,
  )
  const sort = normalizeNullableSort(
    group.sort,
    issues,
    'static-page-group',
    group.id,
    `records.groups.${group.id}.sort`,
  )
  if (!translation || sort === null) {
    return null
  }
  const title = translation.title
  const menuIcon = group.menuIcon
  if (
    !targetTextValuesAreValid(
      { slug: group.slug, title, menuIcon },
      issues,
      'static-page-group',
      group.id,
      `records.groups.${group.id}`,
    )
  ) {
    return null
  }

  return {
    identity: { entityType: 'static-page-group', legacyId: group.id },
    value: {
      kind: 'group',
      slug: group.slug,
      title,
      menuIcon,
      isActive: normalizeNullableBoolean(
        group.isActive,
        issues,
        'static-page-group',
        group.id,
        `records.groups.${group.id}.isActive`,
      ),
      sort,
      createdAt: group.createdAt,
      updatedAt: group.updatedAt,
    },
  }
}

const buildPageRecord = (
  page: LegacyStaticPage,
  groupIds: ReadonlySet<string>,
  issues: StaticPagesIssue[],
  targetIdFor: TargetIdFor,
): StaticPagesPlanRecord | null => {
  const translation = exactUkrainianTranslation(
    page.translations,
    issues,
    'static-page',
    page.id,
    `records.pages.${page.id}.translations`,
  )
  const sort = normalizeNullableSort(
    page.sort,
    issues,
    'static-page',
    page.id,
    `records.pages.${page.id}.sort`,
  )
  if (page.groupId && !groupIds.has(page.groupId)) {
    addIssue(issues, {
      severity: 'blocker',
      code: 'invalid-group-reference',
      entityType: 'static-page',
      legacyId: page.id,
      path: `records.pages.${page.id}.groupId`,
      message: 'Legacy page references a group absent from the export',
    })
  }
  if (!translation || sort === null) {
    return null
  }
  const title = translation.title
  const menuIcon = page.menuIcon
  if (
    !targetTextValuesAreValid(
      { slug: page.slug, title, menuIcon },
      issues,
      'static-page',
      page.id,
      `records.pages.${page.id}`,
    )
  ) {
    return null
  }
  const richText = convertLegacyStaticPageHtml(translation.body, {
    entityType: 'static-page-translation',
    legacyId: translation.id,
    path: `records.pages.${page.id}.translations.${translation.id}.body`,
  })
  issues.push(...richText.issues)
  const isActive = normalizeNullableBoolean(
    page.isActive,
    issues,
    'static-page',
    page.id,
    `records.pages.${page.id}.isActive`,
  )

  return {
    identity: { entityType: 'static-page', legacyId: page.id },
    value: {
      kind: 'page',
      groupId:
        page.groupId && groupIds.has(page.groupId)
          ? targetIdFor({
              entityType: 'static-page-group',
              legacyId: page.groupId,
            })
          : null,
      slug: page.slug,
      title,
      body: richText.document as unknown as JsonValue,
      bodyHtml: richText.html,
      state: isActive ? 'published' : 'draft',
      publishedAt: page.publishedAt,
      inMenu: normalizeNullableBoolean(
        page.inMenu,
        issues,
        'static-page',
        page.id,
        `records.pages.${page.id}.inMenu`,
      ),
      menuIcon,
      sort,
      createdAt: page.createdAt,
      updatedAt: page.updatedAt,
    },
  }
}

const validateMenuCounts = (
  source: StaticPagesSourceExport,
  issues: StaticPagesIssue[],
): void => {
  const adapter = sourceAdapters[source.manifest.sourceVersion]
  const countByGroup = new Map<string, number>()
  for (const page of source.records.pages) {
    if (page.inMenu === true && page.groupId) {
      countByGroup.set(page.groupId, (countByGroup.get(page.groupId) ?? 0) + 1)
    }
  }
  for (const [groupId, count] of countByGroup) {
    if (count > 3) {
      addIssue(issues, {
        severity: 'blocker',
        code: 'invalid-menu-count',
        entityType: 'static-page-group',
        legacyId: groupId,
        path: `records.groups.${groupId}.pages`,
        message: `Legacy group contains ${count} menu pages; target maximum is 3 (${adapter.menuInvariantEvidence})`,
      })
    }
  }
}

const validateAssetRelations = (
  source: StaticPagesSourceExport,
  issues: StaticPagesIssue[],
): void => {
  const { documents, files, galleries, galleryItems, pages } = source.records
  const pageById = new Map(pages.map((page) => [page.id, page]))
  const galleryById = new Map(galleries.map((gallery) => [gallery.id, gallery]))
  const galleryItemById = new Map(galleryItems.map((item) => [item.id, item]))
  const documentById = new Map(
    documents.map((document) => [document.id, document]),
  )
  const fileById = new Map(files.map((file) => [file.id, file]))
  const fileReferenceCounts = new Map<string, number>()
  const referenceFile = (fileId: string): void => {
    fileReferenceCounts.set(fileId, (fileReferenceCounts.get(fileId) ?? 0) + 1)
  }

  for (const page of pages) {
    if (page.galleryId) {
      const gallery = galleryById.get(page.galleryId)
      if (!gallery || gallery.pageId !== page.id) {
        addIssue(issues, {
          severity: 'blocker',
          code: 'invalid-source-relation',
          entityType: 'static-page',
          legacyId: page.id,
          path: `records.pages.${page.id}.galleryId`,
          message:
            'Legacy page/gallery relation is absent or disagrees with its inverse',
        })
      }
    }
    for (const documentId of page.documentIds) {
      const document = documentById.get(documentId)
      if (!document || document.pageId !== page.id) {
        addIssue(issues, {
          severity: 'blocker',
          code: 'invalid-source-relation',
          entityType: 'static-page',
          legacyId: page.id,
          path: `records.pages.${page.id}.documentIds`,
          message:
            'Legacy page/document relation is absent or disagrees with its inverse',
        })
      }
    }
  }

  for (const gallery of galleries) {
    if (pageById.get(gallery.pageId)?.galleryId !== gallery.id) {
      addIssue(issues, {
        severity: 'blocker',
        code: 'invalid-source-relation',
        entityType: 'static-page-gallery',
        legacyId: gallery.id,
        path: `records.galleries.${gallery.id}.pageId`,
        message:
          'Legacy gallery/page relation is absent or disagrees with its inverse',
      })
    }
    for (const itemId of gallery.itemIds) {
      const item = galleryItemById.get(itemId)
      if (!item || item.galleryId !== gallery.id) {
        addIssue(issues, {
          severity: 'blocker',
          code: 'invalid-source-relation',
          entityType: 'static-page-gallery',
          legacyId: gallery.id,
          path: `records.galleries.${gallery.id}.itemIds`,
          message:
            'Legacy gallery/item relation is absent or disagrees with its inverse',
        })
      }
    }
  }

  for (const item of galleryItems) {
    if (!galleryById.get(item.galleryId)?.itemIds.includes(item.id)) {
      addIssue(issues, {
        severity: 'blocker',
        code: 'invalid-source-relation',
        entityType: 'static-page-gallery-item',
        legacyId: item.id,
        path: `records.galleryItems.${item.id}.galleryId`,
        message:
          'Legacy gallery item relation is absent or disagrees with its inverse',
      })
    }
    if (!item.imageFileId || !fileById.has(item.imageFileId)) {
      addIssue(issues, {
        severity: 'blocker',
        code: 'invalid-source-relation',
        entityType: 'static-page-gallery-item',
        legacyId: item.id,
        path: `records.galleryItems.${item.id}.imageFileId`,
        message: 'Legacy gallery item has no checksummed source file',
      })
    } else {
      referenceFile(item.imageFileId)
    }
  }

  for (const document of documents) {
    if (!pageById.get(document.pageId)?.documentIds.includes(document.id)) {
      addIssue(issues, {
        severity: 'blocker',
        code: 'invalid-source-relation',
        entityType: 'static-page-document',
        legacyId: document.id,
        path: `records.documents.${document.id}.pageId`,
        message:
          'Legacy document/page relation is absent or disagrees with its inverse',
      })
    }
    if (!document.fileId || !fileById.has(document.fileId)) {
      addIssue(issues, {
        severity: 'blocker',
        code: 'invalid-source-relation',
        entityType: 'static-page-document',
        legacyId: document.id,
        path: `records.documents.${document.id}.fileId`,
        message: 'Legacy document has no checksummed source file',
      })
    } else {
      referenceFile(document.fileId)
    }
  }

  for (const file of files) {
    if (
      file.legacySize !== null &&
      file.legacySize !== file.sourceObject.byteSize
    ) {
      addIssue(issues, {
        severity: 'blocker',
        code: 'invalid-source-relation',
        entityType: 'static-page-file',
        legacyId: file.id,
        path: `records.files.${file.id}.sourceObject.byteSize`,
        message:
          'Checksummed source object size disagrees with legacy file metadata',
      })
    }
    const referenceCount = fileReferenceCounts.get(file.id) ?? 0
    if (referenceCount === 0) {
      addIssue(issues, {
        severity: 'blocker',
        code: 'invalid-source-relation',
        entityType: 'static-page-file',
        legacyId: file.id,
        path: `records.files.${file.id}`,
        message:
          'Legacy file is unreferenced; retention/disposition requires explicit evidence',
      })
    }
    if (referenceCount > 1) {
      addIssue(issues, {
        severity: 'blocker',
        code: 'invalid-source-relation',
        entityType: 'static-page-file',
        legacyId: file.id,
        path: `records.files.${file.id}`,
        message:
          'Legacy file is referenced more than once and requires an explicit duplication mapping',
      })
    }
    if (file.sourceObject.byteSize === 0) {
      addIssue(issues, {
        severity: 'blocker',
        code: 'invalid-target-value',
        entityType: 'static-page-file',
        legacyId: file.id,
        path: `records.files.${file.id}.sourceObject.byteSize`,
        message: 'Zero-byte legacy files cannot become ready stored objects',
      })
    }
  }
}

const canonicalRelationText = (
  title: string,
  issues: StaticPagesIssue[],
  entityType: string,
  legacyId: string,
  path: string,
): string | null => {
  const parsed = relationTextSchema.safeParse(title)
  if (!parsed.success || parsed.data !== title) {
    addIssue(issues, {
      severity: 'blocker',
      code: 'invalid-target-value',
      entityType,
      legacyId,
      path,
      message:
        'Legacy relation text is not already in the target canonical form',
    })
    return null
  }
  return title
}

const fileExtension = (
  filename: string,
  issues: StaticPagesIssue[],
  legacyId: string,
): string | null => {
  const dotIndex = filename.lastIndexOf('.')
  const extension =
    dotIndex > 0 ? filename.slice(dotIndex + 1).toLowerCase() : ''
  if (!extensionSchema.safeParse(extension).success) {
    addIssue(issues, {
      severity: 'blocker',
      code: 'invalid-target-value',
      entityType: 'static-page-file',
      legacyId,
      path: `records.files.${legacyId}.filename`,
      message:
        'Legacy filename does not provide a safe explicit target extension',
    })
    return null
  }
  return extension
}

const buildAssetRecords = (
  source: StaticPagesSourceExport,
  issues: StaticPagesIssue[],
  targetIdFor: TargetIdFor,
): {
  readonly records: readonly StaticPagesPlanRecord[]
  readonly objects: readonly StaticPagesPlannedObject[]
} => {
  const { documents, files, galleries, galleryItems, pages } = source.records
  const pageById = new Map(pages.map((page) => [page.id, page]))
  const galleryById = new Map(galleries.map((gallery) => [gallery.id, gallery]))
  const fileById = new Map(files.map((file) => [file.id, file]))
  const records: StaticPagesPlanRecord[] = []
  const objects: StaticPagesPlannedObject[] = []

  for (const file of [...files].sort(compareLegacyIds)) {
    const extension = fileExtension(file.filename, issues, file.id)
    const validName =
      originalNameSchema.safeParse(file.filename).success &&
      file.filename.trim() === file.filename
    const validMediaType = mediaTypeSchema.safeParse(file.mimetype).success
    const readyAt = new Date(file.updatedAt)
    const createdAt = new Date(file.createdAt)
    const validLifecycle = readyAt >= createdAt
    if (!validName || !validMediaType || !validLifecycle) {
      addIssue(issues, {
        severity: 'blocker',
        code: 'invalid-target-value',
        entityType: 'static-page-file',
        legacyId: file.id,
        path: `records.files.${file.id}`,
        message:
          'Legacy filename, media type, or timestamps cannot be represented by a ready stored object',
      })
    }
    if (
      !extension ||
      !validName ||
      !validMediaType ||
      !validLifecycle ||
      file.sourceObject.byteSize === 0
    ) {
      continue
    }

    const identity = {
      entityType: 'static-page-file',
      legacyId: file.id,
    }
    const objectId = targetIdFor(identity)
    const objectKey = createOriginalObjectKey({
      municipalityId: source.manifest.municipalityId,
      featureKey: 'static-pages',
      objectId,
      extension,
    })
    records.push({
      identity,
      value: {
        kind: 'stored-object',
        municipalityId: source.manifest.municipalityId,
        ownerFeature: 'static-pages',
        objectKey,
        originalName: file.filename,
        mediaType: file.mimetype,
        sizeBytes: file.sourceObject.byteSize,
        sha256: file.sourceObject.sha256,
        state: 'ready',
        createdAt: file.createdAt,
        readyAt: file.updatedAt,
        retiredAt: null,
        deletedAt: null,
      },
    })
    objects.push({
      source: { ...file.sourceObject },
      target: {
        municipalityId: source.manifest.municipalityId,
        objectId,
        objectKey,
        mediaType: file.mimetype,
      },
    })
  }

  for (const item of [...galleryItems].sort(compareLegacyIds)) {
    const gallery = galleryById.get(item.galleryId)
    const page = gallery ? pageById.get(gallery.pageId) : undefined
    const file = item.imageFileId ? fileById.get(item.imageFileId) : undefined
    const translation = exactUkrainianTranslation(
      item.translations,
      issues,
      'static-page-gallery-item',
      item.id,
      `records.galleryItems.${item.id}.translations`,
    )
    const sort = gallery?.itemIds.indexOf(item.id) ?? -1
    if (!gallery || !page || !file || !translation || sort < 0) {
      continue
    }
    const altText = canonicalRelationText(
      translation.title,
      issues,
      'static-page-gallery-item',
      item.id,
      `records.galleryItems.${item.id}.translations.${translation.id}.title`,
    )
    if (!altText) {
      continue
    }
    records.push({
      identity: {
        entityType: 'static-page-gallery-item',
        legacyId: item.id,
      },
      value: {
        kind: 'gallery-item',
        pageId: targetIdFor({
          entityType: 'static-page',
          legacyId: page.id,
        }),
        storedObjectId: targetIdFor({
          entityType: 'static-page-file',
          legacyId: file.id,
        }),
        altText,
        sort,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
      },
    })
  }

  for (const document of [...documents].sort(compareLegacyIds)) {
    const page = pageById.get(document.pageId)
    const file = document.fileId ? fileById.get(document.fileId) : undefined
    const translation = exactUkrainianTranslation(
      document.translations,
      issues,
      'static-page-document',
      document.id,
      `records.documents.${document.id}.translations`,
    )
    const sort = page?.documentIds.indexOf(document.id) ?? -1
    if (!page || !file || !translation || sort < 0) {
      continue
    }
    const title = canonicalRelationText(
      translation.title,
      issues,
      'static-page-document',
      document.id,
      `records.documents.${document.id}.translations.${translation.id}.title`,
    )
    if (!title) {
      continue
    }
    records.push({
      identity: {
        entityType: 'static-page-document',
        legacyId: document.id,
      },
      value: {
        kind: 'document',
        pageId: targetIdFor({
          entityType: 'static-page',
          legacyId: page.id,
        }),
        storedObjectId: targetIdFor({
          entityType: 'static-page-file',
          legacyId: file.id,
        }),
        title,
        sort,
        createdAt: document.createdAt,
        updatedAt: document.updatedAt,
      },
    })
  }

  return { records, objects }
}

export const buildStaticPagesPlan = (
  source: StaticPagesSourceExport,
  targetIdFor: TargetIdFor,
): StaticPagesPlan => {
  // Indexing the adapter is deliberate: a new serving version cannot silently
  // reuse an older transform merely because its JSON shape happens to parse.
  sourceAdapters[source.manifest.sourceVersion]
  const issues: StaticPagesIssue[] = []
  const { documents, files, galleries, galleryItems, groups, pages } =
    source.records

  for (const [entityType, records] of [
    ['static-page-group', groups],
    ['static-page', pages],
    ['static-page-gallery', galleries],
    ['static-page-gallery-item', galleryItems],
    ['static-page-document', documents],
    ['static-page-file', files],
  ] as const) {
    detectDuplicateIds(records, issues, entityType, `records.${entityType}`)
  }
  detectDuplicateSlugs(groups, issues, 'static-page-group', 'records.groups')
  detectDuplicateSlugs(pages, issues, 'static-page', 'records.pages')
  validateMenuCounts(source, issues)
  validateAssetRelations(source, issues)

  const groupIds = new Set(groups.map(({ id }) => id))
  const records: StaticPagesPlanRecord[] = []
  for (const group of [...groups].sort(compareLegacyIds)) {
    const record = buildGroupRecord(group, issues)
    if (record) {
      records.push(record)
    }
  }
  for (const page of [...pages].sort(compareLegacyIds)) {
    const record = buildPageRecord(page, groupIds, issues, targetIdFor)
    if (record) {
      records.push(record)
    }
  }
  const assets = buildAssetRecords(source, issues, targetIdFor)
  records.push(...assets.records)

  const values = records.map(({ value }) => value)
  const contentSetChecksum = checksumJson(
    asJsonValue(
      files
        .map(({ id, sourceObject }) => ({
          objectId: targetIdFor({
            entityType: 'static-page-file',
            legacyId: id,
          }),
          byteSize: sourceObject.byteSize,
          sha256: sourceObject.sha256,
        }))
        .sort((left, right) => left.objectId.localeCompare(right.objectId)),
    ),
  )
  return {
    sourceVersion: source.manifest.sourceVersion,
    records,
    objects: assets.objects,
    issues,
    counts: {
      groups: groups.length,
      activeGroups: groups.filter(({ isActive }) => isActive === true).length,
      pages: pages.length,
      publishedPages: values.filter(
        (
          value,
        ): value is Extract<
          StaticPagesMigrationValue,
          { readonly kind: 'page' }
        > => value.kind === 'page' && value.state === 'published',
      ).length,
      draftPages: values.filter(
        (value) => value.kind === 'page' && value.state === 'draft',
      ).length,
      groupTranslations: groups.reduce(
        (total, group) => total + group.translations.length,
        0,
      ),
      pageTranslations: pages.reduce(
        (total, page) => total + page.translations.length,
        0,
      ),
    },
    assets: {
      galleries: {
        count: galleries.length,
        checksum: checksumJson(asJsonValue(galleries)),
      },
      galleryItems: {
        count: galleryItems.length,
        checksum: checksumJson(asJsonValue(galleryItems)),
      },
      documents: {
        count: documents.length,
        checksum: checksumJson(asJsonValue(documents)),
      },
      files: {
        count: files.length,
        checksum: checksumJson(asJsonValue(files)),
        totalBytes: files.reduce(
          (total, file) => total + file.sourceObject.byteSize,
          0,
        ),
        contentSetChecksum,
      },
    },
  }
}
