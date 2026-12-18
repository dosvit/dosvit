import type { InvestmentProjectsContractClient } from '@dosvit/contracts/invest-projects'
import type { ReadyStoredObject } from '@dosvit/contracts/stored-objects'
import { createVueSafeClientFacade } from '@dosvit/nuxt-orpc/vue-safe-client'

export type InvestmentProjectsClientSource = {
  readonly investmentProjects: InvestmentProjectsContractClient
  readonly storedObjects: {
    readonly upload: (input: {
      readonly ownerFeature: 'invest-projects'
      readonly file: File
    }) => Promise<ReadyStoredObject>
  }
}

export type InvestmentProjectsClientFacade =
  InvestmentProjectsContractClient & {
    readonly uploadObject: (file: File) => Promise<ReadyStoredObject>
  }

/**
 * oRPC exposes a dynamic proxy. This plain facade keeps Vue serialization
 * probes from becoming accidental procedure calls and centralizes ownership
 * for every Investment Projects upload.
 */
export const createInvestmentProjectsClientFacade = (
  source: InvestmentProjectsClientSource,
): InvestmentProjectsClientFacade => {
  const rpc = source.investmentProjects
  return createVueSafeClientFacade({
    list: rpc.list,
    getBySlug: rpc.getBySlug,
    facets: rpc.facets,
    admin: {
      list: rpc.admin.list,
      get: rpc.admin.get,
      create: rpc.admin.create,
      update: rpc.admin.update,
      publish: rpc.admin.publish,
      unpublish: rpc.admin.unpublish,
      archive: rpc.admin.archive,
      restore: rpc.admin.restore,
      categories: {
        list: rpc.admin.categories.list,
        create: rpc.admin.categories.create,
        update: rpc.admin.categories.update,
        deactivate: rpc.admin.categories.deactivate,
        reactivate: rpc.admin.categories.reactivate,
      },
      fundingSources: {
        list: rpc.admin.fundingSources.list,
        create: rpc.admin.fundingSources.create,
        update: rpc.admin.fundingSources.update,
        deactivate: rpc.admin.fundingSources.deactivate,
        reactivate: rpc.admin.fundingSources.reactivate,
      },
      tags: {
        search: rpc.admin.tags.search,
        create: rpc.admin.tags.create,
        update: rpc.admin.tags.update,
      },
      statistics: rpc.admin.statistics,
    },
    uploadObject: (file) =>
      source.storedObjects.upload({
        ownerFeature: 'invest-projects',
        file,
      }),
  })
}
