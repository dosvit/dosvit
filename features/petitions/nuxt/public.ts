import { createResolver, defineNuxtModule, extendPages } from '@nuxt/kit'

import { petitionsFeatureDefinition } from '../definition'

const resolver = createResolver(import.meta.url)

export const publicPetitionsRouteManifest = [
  {
    name: 'petitions-public-overview',
    path: petitionsFeatureDefinition.publicPath,
    file: '../runtime/app/pages/PublicPetitionsOverviewPage.vue',
  },
  {
    name: 'petitions-public-submit',
    path: `${petitionsFeatureDefinition.publicPath}/submit`,
    file: '../runtime/app/pages/PublicPetitionSubmitPage.vue',
  },
  {
    name: 'petitions-public-list',
    path: `${petitionsFeatureDefinition.publicPath}/list`,
    file: '../runtime/app/pages/PublicPetitionsListPage.vue',
  },
  {
    name: 'petitions-public-rules',
    path: `${petitionsFeatureDefinition.publicPath}/rules`,
    file: '../runtime/app/pages/PublicPetitionsRulesPage.vue',
  },
  {
    name: 'petitions-public-detail',
    path: `${petitionsFeatureDefinition.publicPath}/show/:id`,
    file: '../runtime/app/pages/PublicPetitionDetailPage.vue',
  },
  {
    name: 'petitions-member-cabinet',
    path: '/user/petitions',
    file: '../runtime/app/pages/MemberPetitionsPage.vue',
  },
] as const

export default defineNuxtModule({
  meta: {
    name: `@dosvit/${petitionsFeatureDefinition.key}/public`,
    compatibility: { nuxt: '>=4.5.1' },
  },
  setup() {
    extendPages((pages) => {
      pages.push(
        ...publicPetitionsRouteManifest.map(({ name, path, file }) => ({
          name,
          path,
          file: resolver.resolve(file),
        })),
      )
    })
  },
})
