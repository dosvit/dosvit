import type { ReadyStoredObject } from '@dosvit/contracts/stored-objects'
import type { SurveyContractClient } from '@dosvit/contracts/survey'
import { describe, expect, it, vi } from 'vitest'

import {
  createSurveyClientFacade,
  type SurveyClientSource,
} from './survey-client'

describe('Survey client facade', () => {
  it('copies the complete callable contract and scopes uploads to Survey', async () => {
    const procedure = vi.fn()
    const upload = vi.fn(
      async () =>
        ({
          id: '8f000000-0000-4000-8000-000000000001',
          ownerFeature: 'survey',
          originalName: 'results.pdf',
          mediaType: 'application/pdf',
          sizeBytes: 512,
          sha256: 'a'.repeat(64),
          state: 'ready',
          createdAt: '2026-01-01T00:00:00.000Z',
          readyAt: '2026-01-01T00:00:00.000Z',
        }) as unknown as ReadyStoredObject,
    )
    const rpc = {
      public: {
        overview: procedure,
        about: procedure,
        surveys: { list: procedure, get: procedure },
        results: { get: procedure },
        comments: { list: procedure },
      },
      member: {
        submissions: { state: procedure, submit: procedure },
        results: { get: procedure },
        comments: { create: procedure },
        reactions: { set: procedure, remove: procedure },
      },
      admin: {
        references: procedure,
        about: { get: procedure, update: procedure },
        surveys: {
          list: procedure,
          get: procedure,
          create: procedure,
          updateDraft: procedure,
          schedule: procedure,
          startNow: procedure,
          show: procedure,
          hide: procedure,
          finishNow: procedure,
          archive: procedure,
        },
        results: {
          get: procedure,
          submissions: procedure,
          textAnswers: procedure,
        },
        comments: {
          list: procedure,
          moderate: procedure,
          reactions: procedure,
        },
        attachments: { bind: procedure, unbind: procedure },
        categories: {
          list: procedure,
          create: procedure,
          update: procedure,
          archive: procedure,
        },
      },
    } as unknown as SurveyContractClient
    const source = {
      survey: rpc,
      storedObjects: { upload },
    } as SurveyClientSource

    const facade = createSurveyClientFacade(source)
    expect(facade).not.toBe(rpc)
    expect(facade.admin.surveys.finishNow).not.toBe(procedure)
    expect(facade.admin.results.textAnswers).not.toBe(procedure)

    const file = new File(['results'], 'results.pdf', {
      type: 'application/pdf',
    })
    await facade.uploadObject(file)
    expect(upload).toHaveBeenCalledWith({ ownerFeature: 'survey', file })
  })
})
