import type { ReadyStoredObject } from '@dosvit/contracts/stored-objects'
import type { SurveyContractClient } from '@dosvit/contracts/survey'
import { createVueSafeClientFacade } from '@dosvit/nuxt-orpc/vue-safe-client'

export type SurveyClientSource = {
  readonly survey: SurveyContractClient
  readonly storedObjects: {
    readonly upload: (input: {
      readonly ownerFeature: 'survey'
      readonly file: File
    }) => Promise<ReadyStoredObject>
  }
}

export type SurveyClientFacade = SurveyContractClient & {
  readonly uploadObject: (file: File) => Promise<ReadyStoredObject>
}

/**
 * Copies oRPC procedures out of its dynamic proxy before Vue can inspect it.
 * The upload helper also makes Survey ownership explicit at the feature edge.
 */
export const createSurveyClientFacade = (
  source: SurveyClientSource,
): SurveyClientFacade => {
  const rpc = source.survey
  return createVueSafeClientFacade({
    public: {
      overview: rpc.public.overview,
      about: rpc.public.about,
      surveys: {
        list: rpc.public.surveys.list,
        get: rpc.public.surveys.get,
      },
      results: { get: rpc.public.results.get },
      comments: { list: rpc.public.comments.list },
    },
    member: {
      submissions: {
        state: rpc.member.submissions.state,
        submit: rpc.member.submissions.submit,
      },
      results: { get: rpc.member.results.get },
      comments: { create: rpc.member.comments.create },
      reactions: {
        set: rpc.member.reactions.set,
        remove: rpc.member.reactions.remove,
      },
    },
    admin: {
      references: rpc.admin.references,
      about: {
        get: rpc.admin.about.get,
        update: rpc.admin.about.update,
      },
      surveys: {
        list: rpc.admin.surveys.list,
        get: rpc.admin.surveys.get,
        create: rpc.admin.surveys.create,
        updateDraft: rpc.admin.surveys.updateDraft,
        schedule: rpc.admin.surveys.schedule,
        startNow: rpc.admin.surveys.startNow,
        show: rpc.admin.surveys.show,
        hide: rpc.admin.surveys.hide,
        finishNow: rpc.admin.surveys.finishNow,
        archive: rpc.admin.surveys.archive,
      },
      results: {
        get: rpc.admin.results.get,
        submissions: rpc.admin.results.submissions,
        textAnswers: rpc.admin.results.textAnswers,
      },
      comments: {
        list: rpc.admin.comments.list,
        moderate: rpc.admin.comments.moderate,
        reactions: rpc.admin.comments.reactions,
      },
      attachments: {
        bind: rpc.admin.attachments.bind,
        unbind: rpc.admin.attachments.unbind,
      },
      categories: {
        list: rpc.admin.categories.list,
        create: rpc.admin.categories.create,
        update: rpc.admin.categories.update,
        archive: rpc.admin.categories.archive,
      },
    },
    uploadObject: (file) =>
      source.storedObjects.upload({ ownerFeature: 'survey', file }),
  })
}
