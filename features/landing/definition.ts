export const landingFeatureDefinition = {
  key: 'landing',
  label: 'Головна сторінка',
  publicPath: '/landing',
  adminPath: '/landing',
  permissions: {
    read: 'landing:read',
    write: 'landing:write',
  },
} as const
