import { createResolver, defineNuxtModule, extendPages } from '@nuxt/kit'

import { surveyFeatureDefinition } from '../definition'

const resolver = createResolver(import.meta.url)

export default defineNuxtModule({
  meta: {
    name: `@dosvit/${surveyFeatureDefinition.key}/admin`,
    compatibility: { nuxt: '>=4.5.1' },
  },
  setup() {
    const base = surveyFeatureDefinition.adminPath
    extendPages((pages) => {
      pages.push(
        {
          name: 'survey-admin-index',
          path: base,
          file: resolver.resolve(
            '../runtime/app/pages/AdminSurveysListPage.vue',
          ),
        },
        {
          name: 'survey-admin-create',
          path: `${base}/new`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminSurveyEditorPage.vue',
          ),
        },
        {
          name: 'survey-admin-about',
          path: `${base}/about`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminSurveyAboutPage.vue',
          ),
        },
        {
          name: 'survey-admin-categories',
          path: `${base}/categories`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminSurveyCategoriesPage.vue',
          ),
        },
        {
          name: 'survey-admin-results',
          path: `${base}/:surveyId/results`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminSurveyResultsPage.vue',
          ),
        },
        {
          name: 'survey-admin-submissions',
          path: `${base}/:surveyId/submissions`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminSurveySubmissionsPage.vue',
          ),
        },
        {
          name: 'survey-admin-comments',
          path: `${base}/:surveyId/comments`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminSurveyCommentsPage.vue',
          ),
        },
        {
          name: 'survey-admin-edit',
          path: `${base}/:surveyId`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminSurveyEditorPage.vue',
          ),
        },
      )
    })
  },
})
