import { describe, expect, it, vi } from 'vitest'

import {
  createMunicipalityProfileClientFacade,
  type MunicipalityProfileClient,
} from './municipality-profile-client'

describe('Municipality Profile client facade', () => {
  it('copies the complete contacts and feedback contract', () => {
    const procedure = vi.fn()
    const source = {
      get: procedure,
      update: procedure,
      feedback: {
        upload: procedure,
        submit: procedure,
        admin: {
          list: procedure,
          get: procedure,
          update: procedure,
          download: procedure,
        },
      },
    } as unknown as MunicipalityProfileClient

    const facade = createMunicipalityProfileClientFacade(source)

    expect(facade.get).not.toBe(procedure)
    expect(facade.feedback.upload).not.toBe(procedure)
    expect(facade.feedback.submit).not.toBe(procedure)
    expect(facade.feedback.admin.list).not.toBe(procedure)
    expect(facade.feedback.admin.get).not.toBe(procedure)
    expect(facade.feedback.admin.update).not.toBe(procedure)
    expect(facade.feedback.admin.download).not.toBe(procedure)
  })
})
