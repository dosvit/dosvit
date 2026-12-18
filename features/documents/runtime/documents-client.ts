import type { DosvitContractClient } from '@dosvit/nuxt-orpc'
import { createVueSafeClientFacade } from '@dosvit/nuxt-orpc/vue-safe-client'

type DocumentsClient = DosvitContractClient['documents']

export type DocumentsClientSource = Pick<
  DosvitContractClient,
  'communityStructure' | 'documents' | 'storedObjects'
>

export type DocumentsClientFacade = DocumentsClient & {
  readonly responsibleUnits: {
    readonly references: DocumentsClientSource['communityStructure']['references']
  }
  readonly uploadFile: (
    file: File,
  ) => ReturnType<DocumentsClientSource['storedObjects']['upload']>
}

export const createDocumentsClientFacade = (
  source: DocumentsClientSource,
): DocumentsClientFacade => {
  const rpc = source.documents
  return createVueSafeClientFacade({
    overview: rpc.overview,
    list: rpc.list,
    get: rpc.get,
    facets: rpc.facets,
    archives: {
      list: rpc.archives.list,
      get: rpc.archives.get,
    },
    references: {
      resolveMany: rpc.references.resolveMany,
      search: rpc.references.search,
    },
    tags: {
      references: rpc.tags.references,
    },
    governance: {
      references: rpc.governance.references,
    },
    responsibleUnits: {
      references: source.communityStructure.references,
    },
    files: {
      download: rpc.files.download,
    },
    admin: {
      references: rpc.admin.references,
      list: rpc.admin.list,
      get: rpc.admin.get,
      create: rpc.admin.create,
      update: rpc.admin.update,
      publish: rpc.admin.publish,
      unpublish: rpc.admin.unpublish,
      archive: rpc.admin.archive,
      restore: rpc.admin.restore,
      remove: rpc.admin.remove,
      statistics: rpc.admin.statistics,
      dictionaries: {
        types: rpc.admin.dictionaries.types,
        businessStatuses: rpc.admin.dictionaries.businessStatuses,
        categories: rpc.admin.dictionaries.categories,
        tags: rpc.admin.dictionaries.tags,
        keywords: rpc.admin.dictionaries.keywords,
        convocations: rpc.admin.dictionaries.convocations,
        sessions: rpc.admin.dictionaries.sessions,
      },
      archives: {
        list: rpc.admin.archives.list,
        get: rpc.admin.archives.get,
        create: rpc.admin.archives.create,
        update: rpc.admin.archives.update,
        publish: rpc.admin.archives.publish,
        unpublish: rpc.admin.archives.unpublish,
        archive: rpc.admin.archives.archive,
        restore: rpc.admin.archives.restore,
      },
      bulk: {
        preview: rpc.admin.bulk.preview,
        start: rpc.admin.bulk.start,
        status: rpc.admin.bulk.status,
      },
    },
    uploadFile: (file) =>
      source.storedObjects.upload({
        ownerFeature: 'documents',
        file,
      }),
  })
}
