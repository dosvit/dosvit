import { createResolver, defineNuxtModule, extendPages } from '@nuxt/kit'

import { municipalityProfileFeatureDefinition } from '../definition'

const resolver = createResolver(import.meta.url)

export default defineNuxtModule({
  meta: {
    name: `@dosvit/${municipalityProfileFeatureDefinition.key}/admin`,
    compatibility: {
      nuxt: '>=4.5.1',
    },
  },
  setup() {
    extendPages((pages) => {
      pages.push(
        {
          name: `${municipalityProfileFeatureDefinition.key}-admin`,
          path: municipalityProfileFeatureDefinition.adminPath,
          file: resolver.resolve(
            '../runtime/app/pages/AdminMunicipalityProfilePage.vue',
          ),
        },
        {
          name: `${municipalityProfileFeatureDefinition.key}-feedback-admin`,
          path: `${municipalityProfileFeatureDefinition.adminPath}/feedback`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminMunicipalityFeedbackListPage.vue',
          ),
        },
        {
          name: `${municipalityProfileFeatureDefinition.key}-feedback-detail-admin`,
          path: `${municipalityProfileFeatureDefinition.adminPath}/feedback/:feedbackId`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminMunicipalityFeedbackDetailPage.vue',
          ),
        },
      )
    })
  },
})
