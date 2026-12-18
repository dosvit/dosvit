import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useCalendarClient } from '../../../../features/calendar/runtime/use-calendar-client'
import { useDocumentsClient } from '../../../../features/documents/runtime/use-documents-client'
import { useLandingClient } from '../../../../features/landing/runtime/use-landing-client'
import { useLinksClient } from '../../../../features/links/runtime/use-links-client'
import { useNewsClient } from '../../../../features/news/runtime/use-news-client'
import { useServicesClient } from '../../../../features/services/runtime/use-services-client'

const serializationProbe = vi.hoisted(() => {
  const paths: string[] = []

  const createClientNode = (path: readonly string[]): unknown => {
    const procedure = (_input?: unknown, _options?: unknown) =>
      Promise.resolve(null)

    return new Proxy(procedure, {
      get(target, property, receiver) {
        if (property === 'toJSON') {
          return () => {
            paths.push([...path, 'toJSON'].join('.'))
            return null
          }
        }

        if (typeof property === 'string') {
          return createClientNode([...path, property])
        }

        return Reflect.get(target, property, receiver)
      },
    })
  }

  return {
    client: createClientNode([]),
    paths,
  }
})

vi.mock('@dosvit/nuxt-orpc', () => ({
  useDosvitContractClient: () => serializationProbe.client,
}))

describe('landing contribution client facades', () => {
  beforeEach(() => {
    serializationProbe.paths.length = 0
  })

  it('does not turn Vue serialization probes into oRPC calls', () => {
    const facades = {
      calendar: useCalendarClient(),
      documents: useDocumentsClient(),
      landing: useLandingClient(),
      links: useLinksClient(),
      news: useNewsClient(),
      services: useServicesClient(),
    }

    expect(JSON.stringify(facades)).toBeTypeOf('string')
    expect(serializationProbe.paths).toEqual([])
  })
})
