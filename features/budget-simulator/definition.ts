export const budgetSimulatorFeatureDefinition = {
  key: 'budget-simulator',
  label: 'Симулятор бюджету',
  publicPath: '/budget-simulator',
  adminPath: '/budget-simulator',
  permissions: {
    read: 'budget-simulator:read',
    write: 'budget-simulator:write',
  },
  authoritativeLegacyVersion: '0.0.2-beta.4',
  provider: {
    host: 'simulator.cost.ua',
    origin: 'https://simulator.cost.ua',
    embedding: 'external-link-only',
    /** The current provider is not safe to frame; deny every frame on this route. */
    contentSecurityPolicy: "frame-src 'none'; child-src 'none'",
  },
} as const
