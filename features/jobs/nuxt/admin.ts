import { createResolver, defineNuxtModule, extendPages } from '@nuxt/kit'

import { jobsFeatureDefinition } from '../definition'

const resolver = createResolver(import.meta.url)

export const adminJobsRouteManifest = [
  {
    name: 'jobs-admin-vacancies',
    path: jobsFeatureDefinition.adminPath,
    file: '../runtime/app/pages/AdminJobVacanciesPage.vue',
  },
  {
    name: 'jobs-admin-vacancy-create',
    path: `${jobsFeatureDefinition.adminPath}/vacancies/new`,
    file: '../runtime/app/pages/AdminJobVacancyEditorPage.vue',
  },
  {
    name: 'jobs-admin-applications',
    path: `${jobsFeatureDefinition.adminPath}/applications`,
    file: '../runtime/app/pages/AdminJobApplicationsPage.vue',
  },
  {
    name: 'jobs-admin-application-create',
    path: `${jobsFeatureDefinition.adminPath}/applications/new`,
    file: '../runtime/app/pages/AdminJobApplicationCreatePage.vue',
  },
  {
    name: 'jobs-admin-application-detail',
    path: `${jobsFeatureDefinition.adminPath}/applications/:applicationId`,
    file: '../runtime/app/pages/AdminJobApplicationDetailPage.vue',
  },
  {
    name: 'jobs-admin-categories',
    path: `${jobsFeatureDefinition.adminPath}/categories`,
    file: '../runtime/app/pages/AdminJobCategoriesPage.vue',
  },
  {
    name: 'jobs-admin-settings',
    path: `${jobsFeatureDefinition.adminPath}/settings`,
    file: '../runtime/app/pages/AdminJobSettingsPage.vue',
  },
  {
    name: 'jobs-admin-statistics',
    path: `${jobsFeatureDefinition.adminPath}/statistics`,
    file: '../runtime/app/pages/AdminJobStatisticsPage.vue',
  },
  {
    name: 'jobs-admin-vacancy-edit',
    path: `${jobsFeatureDefinition.adminPath}/vacancies/:vacancyId`,
    file: '../runtime/app/pages/AdminJobVacancyEditorPage.vue',
  },
] as const

export default defineNuxtModule({
  meta: {
    name: `@dosvit/${jobsFeatureDefinition.key}/admin`,
    compatibility: { nuxt: '>=4.5.1' },
  },
  setup() {
    extendPages((pages) => {
      pages.push(
        ...adminJobsRouteManifest.map(({ name, path, file }) => ({
          name,
          path,
          file: resolver.resolve(file),
        })),
      )
    })
  },
})
