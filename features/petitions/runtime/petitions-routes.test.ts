import { describe, expect, it } from 'vitest'

import { adminPetitionsRouteManifest } from '../nuxt/admin'
import { publicPetitionsRouteManifest } from '../nuxt/public'

describe('Petitions Nuxt route contributions', () => {
  it('preserves every legacy public path and the member cabinet', () => {
    expect(publicPetitionsRouteManifest.map(({ path }) => path)).toEqual([
      '/petitions',
      '/petitions/submit',
      '/petitions/list',
      '/petitions/rules',
      '/petitions/show/:id',
      '/user/petitions',
    ])
  })

  it('contributes bounded staff routes for moderation and configuration', () => {
    expect(adminPetitionsRouteManifest.map(({ path }) => path)).toEqual([
      '/petitions',
      '/petitions/new',
      '/petitions/settings',
      '/petitions/help',
      '/petitions/dictionaries',
      '/petitions/statistics',
      '/petitions/notifications',
      '/petitions/:petitionId/signers',
      '/petitions/:petitionId',
    ])
  })

  it('uses globally unique route names across both hosts', () => {
    const names = [
      ...publicPetitionsRouteManifest.map(({ name }) => name),
      ...adminPetitionsRouteManifest.map(({ name }) => name),
    ]
    expect(new Set(names).size).toBe(names.length)
  })

  it('keeps every contributed page inside the feature runtime', () => {
    for (const file of [
      ...publicPetitionsRouteManifest.map(({ file }) => file),
      ...adminPetitionsRouteManifest.map(({ file }) => file),
    ]) {
      expect(file).toMatch(/^\.\.\/runtime\/app\/pages\//u)
      expect(file).toMatch(/\.vue$/u)
    }
  })
})
