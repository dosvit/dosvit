import { createResolver, defineNuxtModule, extendPages } from '@nuxt/kit'

import { jobsFeatureDefinition } from '../definition'

const resolver = createResolver(import.meta.url)

export const publicJobsRouteManifest = [
  {
    name: 'jobs-public-list',
    path: jobsFeatureDefinition.publicPath,
    file: '../runtime/app/pages/PublicJobsListPage.vue',
  },
  {
    name: 'jobs-public-detail',
    path: `${jobsFeatureDefinition.publicPath}/show/:id`,
    file: '../runtime/app/pages/PublicJobDetailPage.vue',
  },
  {
    name: 'jobs-public-apply',
    path: `${jobsFeatureDefinition.publicPath}/submit/:id`,
    file: '../runtime/app/pages/PublicJobApplyPage.vue',
  },
  {
    name: 'jobs-member-applications',
    path: '/user/jobs',
    file: '../runtime/app/pages/MemberJobApplicationsPage.vue',
  },
] as const

export default defineNuxtModule({
  meta: {
    name: `@dosvit/${jobsFeatureDefinition.key}/public`,
    compatibility: { nuxt: '>=4.5.1' },
  },
  setup() {
    extendPages((pages) => {
      pages.push(
        ...publicJobsRouteManifest.map(({ name, path, file }) => ({
          name,
          path,
          file: resolver.resolve(file),
        })),
      )
    })
  },
})
