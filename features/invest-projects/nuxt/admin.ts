import { createResolver, defineNuxtModule, extendPages } from '@nuxt/kit'

import { investmentProjectsFeatureDefinition } from '../definition'
import { resolveMapTileRuntimeConfig } from './map-runtime-config'

const resolver = createResolver(import.meta.url)

export default defineNuxtModule({
  meta: {
    name: `@dosvit/${investmentProjectsFeatureDefinition.key}/admin`,
    compatibility: { nuxt: '>=4.5.1' },
  },
  setup(_options, nuxt) {
    nuxt.options.runtimeConfig.public.dosvitMapTiles =
      resolveMapTileRuntimeConfig(process.env)
    extendPages((pages) => {
      pages.push(
        {
          name: `${investmentProjectsFeatureDefinition.key}-admin-index`,
          path: investmentProjectsFeatureDefinition.adminPath,
          file: resolver.resolve(
            '../runtime/app/pages/AdminInvestmentProjectsPage.vue',
          ),
        },
        {
          name: `${investmentProjectsFeatureDefinition.key}-admin-create`,
          path: `${investmentProjectsFeatureDefinition.adminPath}/new`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminInvestmentProjectFormPage.vue',
          ),
        },
        {
          name: `${investmentProjectsFeatureDefinition.key}-admin-dictionaries`,
          path: `${investmentProjectsFeatureDefinition.adminPath}/dictionaries`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminInvestmentProjectDictionariesPage.vue',
          ),
        },
        {
          name: `${investmentProjectsFeatureDefinition.key}-admin-statistics`,
          path: `${investmentProjectsFeatureDefinition.adminPath}/statistics`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminInvestmentProjectStatisticsPage.vue',
          ),
        },
        {
          name: `${investmentProjectsFeatureDefinition.key}-admin-edit`,
          path: `${investmentProjectsFeatureDefinition.adminPath}/:projectId`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminInvestmentProjectFormPage.vue',
          ),
        },
      )
    })
  },
})
