import type { JobsContractClient } from '@dosvit/contracts/jobs'
import type { ReadyStoredObject } from '@dosvit/contracts/stored-objects'
import { createVueSafeClientFacade } from '@dosvit/nuxt-orpc/vue-safe-client'

export type JobsClientSource = {
  readonly jobs: JobsContractClient
  readonly storedObjects: {
    readonly upload: (input: {
      readonly ownerFeature: 'jobs'
      readonly file: File
    }) => Promise<ReadyStoredObject>
  }
}

export type JobsClientFacade = JobsContractClient & {
  readonly uploadObject: (file: File) => Promise<ReadyStoredObject>
}

/** Copies oRPC procedures out of its dynamic proxy before Vue inspects it. */
export const createJobsClientFacade = (
  source: JobsClientSource,
): JobsClientFacade => {
  const rpc = source.jobs
  return createVueSafeClientFacade({
    vacancies: {
      list: rpc.vacancies.list,
      get: rpc.vacancies.get,
      facets: rpc.vacancies.facets,
    },
    applications: {
      create: rpc.applications.create,
      mine: rpc.applications.mine,
      getMine: rpc.applications.getMine,
    },
    media: {
      downloadCompetitionResult: rpc.media.downloadCompetitionResult,
      downloadOwnResume: rpc.media.downloadOwnResume,
    },
    admin: {
      references: rpc.admin.references,
      settings: {
        get: rpc.admin.settings.get,
        update: rpc.admin.settings.update,
      },
      vacancies: {
        list: rpc.admin.vacancies.list,
        get: rpc.admin.vacancies.get,
        create: rpc.admin.vacancies.create,
        update: rpc.admin.vacancies.update,
        publish: rpc.admin.vacancies.publish,
        archive: rpc.admin.vacancies.archive,
        restore: rpc.admin.vacancies.restore,
      },
      applications: {
        list: rpc.admin.applications.list,
        get: rpc.admin.applications.get,
        create: rpc.admin.applications.create,
        updateStatus: rpc.admin.applications.updateStatus,
        updateNotes: rpc.admin.applications.updateNotes,
        downloadResume: rpc.admin.applications.downloadResume,
      },
      categories: {
        list: rpc.admin.categories.list,
        create: rpc.admin.categories.create,
        update: rpc.admin.categories.update,
        deactivate: rpc.admin.categories.deactivate,
        reactivate: rpc.admin.categories.reactivate,
      },
      statistics: rpc.admin.statistics,
    },
    uploadObject: (file) =>
      source.storedObjects.upload({ ownerFeature: 'jobs', file }),
  })
}
