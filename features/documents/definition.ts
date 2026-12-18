export const documentsFeatureDefinition = {
  key: 'documents',
  label: 'Документи',
  publicPath: '/documents',
  adminPath: '/documents',
  permissions: {
    read: 'documents:read',
    write: 'documents:write',
    publish: 'documents:publish',
    dictionaries: 'documents:dictionaries',
    archives: 'documents:archives',
  },
} as const
