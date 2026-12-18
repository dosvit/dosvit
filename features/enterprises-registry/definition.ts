export const enterprisesRegistryFeatureDefinition = {
  key: 'enterprises-registry',
  label: 'Підприємства громади',
  publicPath: '/enterprises-registry',
  adminPath: '/enterprises',
  permissions: {
    read: 'enterprises-registry:read',
    write: 'enterprises-registry:write',
    dictionaries: 'enterprises-registry:dictionaries',
  },
} as const
