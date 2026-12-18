import {
  createResolver,
  defineNuxtModule,
  extendPages,
  extendRouteRules,
} from '@nuxt/kit'

import { budgetSimulatorFeatureDefinition } from '../definition'

const resolver = createResolver(import.meta.url)

export default defineNuxtModule({
  meta: {
    name: `@dosvit/${budgetSimulatorFeatureDefinition.key}/public`,
    compatibility: { nuxt: '>=4.5.1' },
  },
  setup() {
    extendPages((pages) => {
      pages.push({
        name: `${budgetSimulatorFeatureDefinition.key}-public-index`,
        path: budgetSimulatorFeatureDefinition.publicPath,
        file: resolver.resolve(
          '../runtime/app/pages/PublicBudgetSimulatorPage.vue',
        ),
      })
    })
    extendRouteRules(budgetSimulatorFeatureDefinition.publicPath, {
      headers: {
        'content-security-policy':
          budgetSimulatorFeatureDefinition.provider.contentSecurityPolicy,
      },
    })
  },
})
