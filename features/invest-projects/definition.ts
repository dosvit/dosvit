export const investmentProjectsFeatureDefinition = {
  key: 'invest-projects',
  label: 'Проєкти громади',
  publicPath: '/invest-projects',
  adminPath: '/invest-projects',
  objectOwnerFeature: 'invest-projects',
  permissions: {
    read: 'invest-projects:read',
    write: 'invest-projects:write',
    publish: 'invest-projects:publish',
    dictionaries: 'invest-projects:dictionaries',
  },
} as const
