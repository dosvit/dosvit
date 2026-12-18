import { createResolver, defineNuxtModule, extendPages } from '@nuxt/kit'

import { petitionsFeatureDefinition } from '../definition'

const resolver = createResolver(import.meta.url)

export const adminPetitionsRouteManifest = [
  {
    name: 'petitions-admin-index',
    path: petitionsFeatureDefinition.adminPath,
    file: '../runtime/app/pages/AdminPetitionsPage.vue',
  },
  {
    name: 'petitions-admin-create',
    path: `${petitionsFeatureDefinition.adminPath}/new`,
    file: '../runtime/app/pages/AdminPetitionEditorPage.vue',
  },
  {
    name: 'petitions-admin-settings',
    path: `${petitionsFeatureDefinition.adminPath}/settings`,
    file: '../runtime/app/pages/AdminPetitionSettingsPage.vue',
  },
  {
    name: 'petitions-admin-help',
    path: `${petitionsFeatureDefinition.adminPath}/help`,
    file: '../runtime/app/pages/AdminPetitionHelpPage.vue',
  },
  {
    name: 'petitions-admin-dictionaries',
    path: `${petitionsFeatureDefinition.adminPath}/dictionaries`,
    file: '../runtime/app/pages/AdminPetitionDictionariesPage.vue',
  },
  {
    name: 'petitions-admin-statistics',
    path: `${petitionsFeatureDefinition.adminPath}/statistics`,
    file: '../runtime/app/pages/AdminPetitionStatisticsPage.vue',
  },
  {
    name: 'petitions-admin-notifications',
    path: `${petitionsFeatureDefinition.adminPath}/notifications`,
    file: '../runtime/app/pages/AdminPetitionNotificationsPage.vue',
  },
  {
    name: 'petitions-admin-signers',
    path: `${petitionsFeatureDefinition.adminPath}/:petitionId/signers`,
    file: '../runtime/app/pages/AdminPetitionSignersPage.vue',
  },
  {
    name: 'petitions-admin-edit',
    path: `${petitionsFeatureDefinition.adminPath}/:petitionId`,
    file: '../runtime/app/pages/AdminPetitionEditorPage.vue',
  },
] as const

export default defineNuxtModule({
  meta: {
    name: `@dosvit/${petitionsFeatureDefinition.key}/admin`,
    compatibility: { nuxt: '>=4.5.1' },
  },
  setup() {
    extendPages((pages) => {
      pages.push(
        ...adminPetitionsRouteManifest.map(({ name, path, file }) => ({
          name,
          path,
          file: resolver.resolve(file),
        })),
      )
    })
  },
})
