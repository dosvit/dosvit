export const staticPagesFeatureDefinition = {
  key: 'static-pages',
  label: 'Корисна інформація',
  publicPath: '/useful-info',
  adminPath: '/static-pages',
  permissions: {
    read: 'static-pages:read',
    write: 'static-pages:write',
    groups: 'static-pages:groups',
    publish: 'static-pages:publish',
  },
} as const
