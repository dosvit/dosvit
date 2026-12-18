import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

import { adminJobsRouteManifest } from '../../nuxt/admin'
import { publicJobsRouteManifest } from '../../nuxt/public'

describe('Jobs Nuxt route contributions', () => {
  it('preserves the legacy public route family and adds the member cabinet', () => {
    expect(publicJobsRouteManifest.map(({ path }) => path)).toEqual([
      '/jobs',
      '/jobs/show/:id',
      '/jobs/submit/:id',
      '/user/jobs',
    ])
  })

  it('registers the legacy-shaped vacancy URL for durable alias resolution', () => {
    const detail = publicJobsRouteManifest.find(
      ({ name }) => name === 'jobs-public-detail',
    )
    expect(detail?.path).toBe('/jobs/show/:id')
    expect(detail?.path.replace(':id', 'legacy-vacancy-cuid')).toBe(
      '/jobs/show/legacy-vacancy-cuid',
    )
  })

  it('contributes bounded staff routes for every Jobs workspace', () => {
    expect(adminJobsRouteManifest.map(({ path }) => path)).toEqual([
      '/jobs',
      '/jobs/vacancies/new',
      '/jobs/applications',
      '/jobs/applications/new',
      '/jobs/applications/:applicationId',
      '/jobs/categories',
      '/jobs/settings',
      '/jobs/statistics',
      '/jobs/vacancies/:vacancyId',
    ])
  })

  it('keeps names unique and pages feature-local', () => {
    const routes = [...publicJobsRouteManifest, ...adminJobsRouteManifest]
    const names = routes.map(({ name }) => name)
    expect(new Set(names).size).toBe(names.length)
    for (const { file } of routes) {
      expect(file).toMatch(/^\.\.\/runtime\/app\/pages\/.*\.vue$/u)
      expect(
        existsSync(
          fileURLToPath(
            new URL(file, new URL('../../nuxt/public.ts', import.meta.url)),
          ),
        ),
      ).toBe(true)
    }
  })
})
