export const communityStructureFeatureDefinition = {
  key: 'community-structure',
  label: 'Структура громади',
  publicPath: '/cc-structure',
  adminPath: '/community-structure',
  permissions: {
    read: 'community-structure:read',
    write: 'community-structure:write',
    dictionaries: 'community-structure:dictionaries',
  },
} as const

export const communityStructurePublicUnitPath = (slug: string): string =>
  `${communityStructureFeatureDefinition.publicPath}/unit/${slug}`
