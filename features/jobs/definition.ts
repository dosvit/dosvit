export const jobsFeatureDefinition = {
  key: 'jobs',
  label: 'Вакансії',
  publicPath: '/jobs',
  adminPath: '/jobs',
  objectOwnerFeature: 'jobs',
  permissions: {
    read: 'jobs:read',
    write: 'jobs:write',
    publish: 'jobs:publish',
    applications: 'jobs:applications',
    dictionaries: 'jobs:dictionaries',
    settings: 'jobs:settings',
    statistics: 'jobs:statistics',
  },
  authoritativeLegacyVersions: [
    '0.1.1-beta.12',
    '0.1.1-beta.13',
    '0.1.1-beta.14',
  ],
} as const
