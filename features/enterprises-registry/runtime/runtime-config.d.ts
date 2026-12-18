declare module 'nuxt/schema' {
  interface PublicRuntimeConfig {
    dosvitMapTiles: {
      readonly urlTemplate: string
      readonly providerAttribution: string
    }
  }
}

export {}
