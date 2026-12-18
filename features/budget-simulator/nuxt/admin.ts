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
    name: `@dosvit/${budgetSimulatorFeatureDefinition.key}/admin`,
    compatibility: { nuxt: '>=4.5.1' },
  },
  setup() {
    extendPages((pages) => {
      pages.push({
        name: `${budgetSimulatorFeatureDefinition.key}-admin-index`,
        path: budgetSimulatorFeatureDefinition.adminPath,
        file: resolver.resolve(
          '../runtime/app/pages/AdminBudgetSimulatorPage.vue',
        ),
      })
    })
    extendRouteRules(budgetSimulatorFeatureDefinition.adminPath, {
      headers: {
        'content-security-policy':
          budgetSimulatorFeatureDefinition.provider.contentSecurityPolicy,
      },
    })
  },
})
