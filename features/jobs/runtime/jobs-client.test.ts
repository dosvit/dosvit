import type { ReadyStoredObject } from '@dosvit/contracts/stored-objects'
import { describe, expect, it, vi } from 'vitest'

import { createJobsClientFacade, type JobsClientSource } from './jobs-client'

const sourceWith = (
  procedure: ReturnType<typeof vi.fn>,
  upload = procedure,
): JobsClientSource =>
  ({
    jobs: {
      vacancies: { list: procedure, get: procedure, facets: procedure },
      applications: {
        create: procedure,
        mine: procedure,
        getMine: procedure,
      },
      media: {
        downloadCompetitionResult: procedure,
        downloadOwnResume: procedure,
      },
      admin: {
        references: procedure,
        settings: { get: procedure, update: procedure },
        vacancies: {
          list: procedure,
          get: procedure,
          create: procedure,
          update: procedure,
          publish: procedure,
          archive: procedure,
          restore: procedure,
        },
        applications: {
          list: procedure,
          get: procedure,
          create: procedure,
          updateStatus: procedure,
          updateNotes: procedure,
          downloadResume: procedure,
        },
        categories: {
          list: procedure,
          create: procedure,
          update: procedure,
          deactivate: procedure,
          reactivate: procedure,
        },
        statistics: procedure,
      },
    },
    storedObjects: { upload },
  }) as unknown as JobsClientSource

describe('Jobs client facade', () => {
  it('copies every contract branch without invoking a procedure', () => {
    const procedure = vi.fn()
    const facade = createJobsClientFacade(sourceWith(procedure))
    expect(facade.vacancies.facets).not.toBe(procedure)
    expect(facade.applications.getMine).not.toBe(procedure)
    expect(facade.admin.vacancies.publish).not.toBe(procedure)
    expect(facade.admin.applications.updateNotes).not.toBe(procedure)
    expect(facade.admin.categories.reactivate).not.toBe(procedure)
    expect(procedure).not.toHaveBeenCalled()
  })

  it('scopes uploads to the Jobs owner boundary', async () => {
    const procedure = vi.fn()
    const upload = vi.fn(
      async () =>
        ({
          id: '8f000000-0000-4000-8000-000000000001',
          ownerFeature: 'jobs',
          originalName: 'resume.pdf',
          mediaType: 'application/pdf',
          sizeBytes: 128,
          sha256: 'a'.repeat(64),
          state: 'ready',
          createdAt: '2026-01-01T00:00:00.000Z',
          readyAt: '2026-01-01T00:00:00.000Z',
        }) as unknown as ReadyStoredObject,
    )
    const facade = createJobsClientFacade(sourceWith(procedure, upload))
    const file = new File(['resume'], 'resume.pdf', {
      type: 'application/pdf',
    })
    await facade.uploadObject(file)
    expect(upload).toHaveBeenCalledWith({ ownerFeature: 'jobs', file })
  })
})
