export const linksFeatureDefinition = {
  key: 'links',
  label: 'Сторонні сервіси',
  publicPath: '/links',
  adminPath: '/links',
  permissions: {
    read: 'links:read',
    write: 'links:write',
  },
} as const
