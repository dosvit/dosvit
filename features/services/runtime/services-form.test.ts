import type {
  CitizenServiceAdminDetail,
  ServiceSectionAdminDetail,
} from '@dosvit/contracts/services'
import { emptyServicesDocument } from '@dosvit/contracts/services'
import { describe, expect, it } from 'vitest'
import { reactive } from 'vue'

import {
  citizenServiceDetailToWrite,
  createEmptyCitizenService,
  hasDormantInternalServiceContent,
  serviceSectionDetailToWrite,
  usePersistedServicesFormIdentity,
} from './services-form'

describe('Services form model', () => {
  it('starts as an incomplete internal draft without invented IDs', () => {
    const draft = createEmptyCitizenService()
    expect(draft.kind).toBe('internal')
    expect(draft.sectionId).toBe('')
    expect(draft.templates).toEqual([])
  })

  it('addresses post-create saves and lifecycle actions while the edit route resolves', () => {
    const identity = usePersistedServicesFormIdentity(null)
    const saved = { id: 'a7000000-0000-4000-8000-000000000005' }

    expect(identity.isCreating.value).toBe(true)
    identity.acceptRecord(saved)

    expect(identity.id.value).toBe(saved.id)
    expect(identity.isCreating.value).toBe(false)
  })

  it('preserves owned relation IDs when an item is edited', () => {
    const item = {
      id: 'a7000000-0000-4000-8000-000000000001',
      state: 'draft',
      kind: 'internal',
      section: {
        id: 'a7000000-0000-4000-8000-000000000002',
        state: 'published',
        slug: 'section',
        title: 'Розділ',
        iconKey: 1,
        sortOrder: 0,
        parentId: null,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        archivedAt: null,
      },
      slug: 'service',
      externalUrl: null,
      title: 'Послуга',
      sortOrder: 0,
      body: emptyServicesDocument,
      bodyHtml: '',
      instructions: emptyServicesDocument,
      instructionsHtml: '',
      serviceTerm: null,
      refusal: emptyServicesDocument,
      refusalHtml: '',
      resultText: null,
      mapUrl: null,
      onlineLinks: [],
      regulatoryLinks: [],
      rates: [],
      ratesUpdatedAt: null,
      providerIds: [],
      relatedDocumentIds: [],
      rateRegulationDocumentIds: [],
      templates: [
        {
          id: 'a7000000-0000-4000-8000-000000000003',
          objectId: 'a7000000-0000-4000-8000-000000000004',
          title: 'Форма',
          sortOrder: 10,
          object: {
            id: 'a7000000-0000-4000-8000-000000000004',
            originalName: 'forma.pdf',
            mediaType: 'application/pdf',
            sizeBytes: 120,
            state: 'ready',
          },
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      archivedAt: null,
    } satisfies CitizenServiceAdminDetail

    expect(citizenServiceDetailToWrite(reactive(item)).templates).toEqual([
      {
        id: 'a7000000-0000-4000-8000-000000000003',
        objectId: 'a7000000-0000-4000-8000-000000000004',
        title: 'Форма',
        sortOrder: 10,
      },
    ])
  })

  it('copies rich text from reactive edit-route records', () => {
    const section = reactive({
      id: 'a7000000-0000-4000-8000-000000000001',
      state: 'published',
      slug: 'section',
      title: 'Розділ',
      welcome: emptyServicesDocument,
      welcomeHtml: '',
      iconKey: 1,
      sortOrder: 0,
      parentId: null,
      responsible: null,
      newsTagId: null,
      documentTagId: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      archivedAt: null,
    } satisfies ServiceSectionAdminDetail)

    expect(serviceSectionDetailToWrite(section).welcome).toEqual(
      emptyServicesDocument,
    )
  })

  it('detects retained internal data before switching to an external service', () => {
    const blank = createEmptyCitizenService()
    blank.slug = null
    expect(hasDormantInternalServiceContent(blank)).toBe(false)

    blank.resultText = 'Витяг'
    expect(hasDormantInternalServiceContent(blank)).toBe(true)
  })
})
