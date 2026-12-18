export const publicDiscussionsFeatureDefinition = {
  key: 'public-discussions',
  label: 'Громадські обговорення',
  publicPath: '/public-discussions',
  adminPath: '/public-discussions',
  permissions: {
    read: 'public-discussions:read',
    write: 'public-discussions:write',
    publish: 'public-discussions:publish',
    moderate: 'public-discussions:moderate',
    dictionaries: 'public-discussions:dictionaries',
  },
  authoritativeLegacyVersion: '0.1.1-beta.15',
} as const
