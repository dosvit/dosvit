export const newsFeatureDefinition = {
  key: 'news',
  label: 'Новини',
  publicPath: '/news',
  adminPath: '/news',
  permissions: {
    read: 'news:read',
    write: 'news:write',
    publish: 'news:publish',
    dictionaries: 'news:dictionaries',
  },
} as const
