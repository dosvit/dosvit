export const economicProfileFeatureDefinition = {
  key: 'economic-profile',
  label: 'Економічний профіль громади',
  publicPath: '/economic-profile',
  adminPath: '/economic-profile',
  permissions: {
    read: 'economic-profile:read',
    write: 'economic-profile:write',
    publish: 'economic-profile:publish',
  },
  authoritativeLegacyVersion: '0.1.0-beta.5',
} as const
