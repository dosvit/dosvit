export const broadcastsFeatureDefinition = {
  key: 'broadcasts',
  label: 'Трансляції',
  publicPath: '/broadcasts',
  adminPath: '/broadcasts',
  permissions: {
    read: 'broadcasts:read',
    write: 'broadcasts:write',
    publish: 'broadcasts:publish',
  },
} as const
