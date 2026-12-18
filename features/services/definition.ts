export const servicesFeatureDefinition = {
  key: 'services',
  label: 'Послуги громадянам',
  publicPath: '/services',
  adminPath: '/services',
  landingContribution: {
    key: 'services.latest-services',
    label: 'Послуги',
  },
  objectOwnerFeature: 'services',
  permissions: {
    read: 'services:read',
    write: 'services:write',
    publish: 'services:publish',
    settings: 'services:settings',
  },
  authoritativeLegacyVersion: '0.0.1-beta.18',
} as const
