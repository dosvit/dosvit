import { describe, expect, it } from 'vitest'

import {
  appealsSearchProjectionRequestedDataSchema,
  broadcastsSearchProjectionRequestedDataSchema,
  calendarSearchProjectionRequestedDataSchema,
  createAppealsSearchProjectionRequestedEvent,
  createAppealsSearchRebuildRequestedEvent,
  createBroadcastsSearchProjectionRequestedEvent,
  createBroadcastsSearchRebuildRequestedEvent,
  createCalendarSearchProjectionRequestedEvent,
  createCalendarSearchRebuildRequestedEvent,
  createDocumentsBulkRequestedEvent,
  createDocumentsSearchProjectionRequestedEvent,
  createDocumentsSearchRebuildRequestedEvent,
  createEDataSpendingSyncRequestedEvent,
  createEnterprisesRegistrySearchProjectionRequestedEvent,
  createEnterprisesRegistrySearchRebuildRequestedEvent,
  createInvestmentProjectsSearchProjectionRequestedEvent,
  createInvestmentProjectsSearchRebuildRequestedEvent,
  createJobsSearchProjectionRequestedEvent,
  createJobsSearchRebuildRequestedEvent,
  createMunicipalityFeatureChangedEvent,
  createNewsSearchProjectionRequestedEvent,
  createNewsSearchRebuildRequestedEvent,
  createNotificationDeliveryRequestedEvent,
  createOpenBudgetSyncRequestedEvent,
  createPetitionsSearchProjectionRequestedEvent,
  createPetitionsSearchRebuildRequestedEvent,
  createProzorroTendersSyncRequestedEvent,
  createPublicDiscussionsSearchProjectionRequestedEvent,
  createPublicDiscussionsSearchRebuildRequestedEvent,
  createServicesSearchProjectionRequestedEvent,
  createServicesSearchRebuildRequestedEvent,
  createStaticPageSearchProjectionRequestedEvent,
  createSurveySearchProjectionRequestedEvent,
  createSurveySearchRebuildRequestedEvent,
  documentsBulkRequestedDataSchema,
  documentsSearchProjectionRequestedDataSchema,
  eDataSpendingSyncRequestedDataSchema,
  enterprisesRegistrySearchProjectionRequestedDataSchema,
  investmentProjectsSearchProjectionRequestedDataSchema,
  jobsSearchProjectionRequestedDataSchema,
  municipalityFeatureChangedDataSchema,
  newsSearchProjectionRequestedDataSchema,
  notificationDeliveryRequestedDataSchema,
  openBudgetSyncRequestedDataSchema,
  petitionsSearchProjectionRequestedDataSchema,
  prozorroTendersSyncRequestedDataSchema,
  publicDiscussionsSearchProjectionRequestedDataSchema,
  servicesSearchProjectionRequestedDataSchema,
  staticPageSearchProjectionRequestedDataSchema,
  surveySearchProjectionRequestedDataSchema,
} from './index'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const secondMunicipalityId = '00000000-0000-4000-8000-000000000002'
const recordId = '00000000-0000-4000-8000-000000000011'
const requestId = '00000000-0000-4000-8000-000000000021'

describe('job event contracts', () => {
  it('creates stable producer-side event ids', () => {
    expect(
      createStaticPageSearchProjectionRequestedEvent({
        municipalityId,
        recordId,
        idempotencyKey: 'page:11:version:4',
      }),
    ).toEqual({
      id: `sp-project:${municipalityId}:page:11:version:4`,
      name: 'dosvit/static-pages.search-projection.requested',
      data: {
        municipalityId,
        recordId,
        idempotencyKey: 'page:11:version:4',
      },
    })
  })

  it('creates a strict opaque Prozorro synchronization event', () => {
    const event = createProzorroTendersSyncRequestedEvent({
      municipalityId,
      idempotencyKey: 'manual:prozorro:001',
      lookbackHours: 72,
    })
    expect(event).toEqual({
      id: `prozorro-sync:${municipalityId}:manual:prozorro:001`,
      name: 'dosvit/prozorro-tenders.sync-requested',
      data: {
        municipalityId,
        idempotencyKey: 'manual:prozorro:001',
        lookbackHours: 72,
      },
    })
    expect(
      prozorroTendersSyncRequestedDataSchema.safeParse({
        ...event.data,
        ownerName: 'must not cross the event boundary',
      }).success,
    ).toBe(false)
  })

  it('creates strict official-finance synchronization events', () => {
    expect(
      createEDataSpendingSyncRequestedEvent({
        municipalityId,
        sourceKind: 'transaction',
        idempotencyKey: 'manual:e-data:001',
      }),
    ).toEqual({
      id: `e-data-spending-sync:${municipalityId}:manual:e-data:001`,
      name: 'dosvit/e-data-spending.sync-requested',
      data: {
        municipalityId,
        sourceKind: 'transaction',
        idempotencyKey: 'manual:e-data:001',
      },
    })
    expect(
      createOpenBudgetSyncRequestedEvent({
        municipalityId,
        idempotencyKey: 'manual:open-budget:001',
      }),
    ).toEqual({
      id: `open-budget-sync:${municipalityId}:manual:open-budget:001`,
      name: 'dosvit/open-budget.sync-requested',
      data: {
        municipalityId,
        idempotencyKey: 'manual:open-budget:001',
      },
    })
    expect(
      eDataSpendingSyncRequestedDataSchema.safeParse({
        municipalityId,
        sourceKind: 'transaction',
        idempotencyKey: 'valid-key',
        ownerEdrpou: 'must-not-cross',
      }).success,
    ).toBe(false)
    expect(
      openBudgetSyncRequestedDataSchema.safeParse({
        municipalityId,
        idempotencyKey: 'valid-key',
        budgetId: 'must-not-cross',
      }).success,
    ).toBe(false)
  })

  it('creates strict News projection and rebuild events', () => {
    expect(
      createNewsSearchProjectionRequestedEvent({
        municipalityId,
        recordId,
        idempotencyKey: 'article:11:version:4',
      }),
    ).toEqual({
      id: `news-project:${municipalityId}:article:11:version:4`,
      name: 'dosvit/news.search-projection.requested',
      data: {
        municipalityId,
        recordId,
        idempotencyKey: 'article:11:version:4',
      },
    })
    expect(
      createNewsSearchRebuildRequestedEvent({
        municipalityId,
        generation: 'mutation_12345678',
        idempotencyKey: 'dictionary:tag:11',
      }).name,
    ).toBe('dosvit/news.search-rebuild.requested')
    expect(
      newsSearchProjectionRequestedDataSchema.safeParse({
        municipalityId,
        recordId,
        idempotencyKey: 'valid-key',
        articleTitle: 'must not cross the event boundary',
      }).success,
    ).toBe(false)
  })

  it('creates strict Calendar projection and rebuild events', () => {
    expect(
      createCalendarSearchProjectionRequestedEvent({
        municipalityId,
        recordId,
        idempotencyKey: 'event:11:version:4',
      }),
    ).toEqual({
      id: `calendar-project:${municipalityId}:event:11:version:4`,
      name: 'dosvit/calendar.search-projection.requested',
      data: {
        municipalityId,
        recordId,
        idempotencyKey: 'event:11:version:4',
      },
    })
    expect(
      createCalendarSearchRebuildRequestedEvent({
        municipalityId,
        generation: 'mutation_12345678',
        idempotencyKey: 'dictionary:type:11',
      }).name,
    ).toBe('dosvit/calendar.search-rebuild.requested')
    expect(
      calendarSearchProjectionRequestedDataSchema.safeParse({
        municipalityId,
        recordId,
        idempotencyKey: 'valid-key',
        eventTitle: 'must not cross the event boundary',
      }).success,
    ).toBe(false)
  })

  it('creates strict Documents projection and rebuild events', () => {
    expect(
      createDocumentsSearchProjectionRequestedEvent({
        municipalityId,
        recordId,
        idempotencyKey: 'document:11:version:4',
      }),
    ).toEqual({
      id: `documents-project:${municipalityId}:document:11:version:4`,
      name: 'dosvit/documents.search-projection.requested',
      data: {
        municipalityId,
        recordId,
        idempotencyKey: 'document:11:version:4',
      },
    })
    expect(
      createDocumentsSearchRebuildRequestedEvent({
        municipalityId,
        generation: 'mutation_12345678',
        idempotencyKey: 'documents:manual:11',
      }).name,
    ).toBe('dosvit/documents.search-rebuild.requested')
    expect(
      documentsSearchProjectionRequestedDataSchema.safeParse({
        municipalityId,
        recordId,
        idempotencyKey: 'valid-key',
        documentTitle: 'must not cross the event boundary',
      }).success,
    ).toBe(false)
  })

  it('creates a strict durable Documents bulk event', () => {
    const event = createDocumentsBulkRequestedEvent({
      municipalityId,
      runId: recordId,
      idempotencyKey: 'bulk:documents:11',
    })

    expect(event).toEqual({
      id: `documents-bulk:${municipalityId}:bulk:documents:11`,
      name: 'dosvit/documents.bulk.requested',
      data: {
        municipalityId,
        runId: recordId,
        idempotencyKey: 'bulk:documents:11',
      },
    })
    expect(
      documentsBulkRequestedDataSchema.safeParse({
        ...event.data,
        documentTitle: 'must not cross the event boundary',
      }).success,
    ).toBe(false)
  })

  it('creates strict Services projection and rebuild events', () => {
    expect(
      createServicesSearchProjectionRequestedEvent({
        municipalityId,
        recordId,
        idempotencyKey: 'service:11:version:4',
      }),
    ).toEqual({
      id: `services-project:${municipalityId}:service:11:version:4`,
      name: 'dosvit/services.search-projection.requested',
      data: {
        municipalityId,
        recordId,
        idempotencyKey: 'service:11:version:4',
      },
    })
    expect(
      createServicesSearchRebuildRequestedEvent({
        municipalityId,
        generation: 'mutation_12345678',
        idempotencyKey: 'services:section:11',
      }).name,
    ).toBe('dosvit/services.search-rebuild.requested')
    expect(
      servicesSearchProjectionRequestedDataSchema.safeParse({
        municipalityId,
        recordId,
        idempotencyKey: 'valid-key',
        serviceTitle: 'must not cross the event boundary',
      }).success,
    ).toBe(false)
  })

  it('creates strict Broadcasts projection and rebuild events', () => {
    expect(
      createBroadcastsSearchProjectionRequestedEvent({
        municipalityId,
        recordId,
        idempotencyKey: 'broadcast:11:version:4',
      }),
    ).toEqual({
      id: `broadcasts-project:${municipalityId}:broadcast:11:version:4`,
      name: 'dosvit/broadcasts.search-projection.requested',
      data: {
        municipalityId,
        recordId,
        idempotencyKey: 'broadcast:11:version:4',
      },
    })
    expect(
      createBroadcastsSearchRebuildRequestedEvent({
        municipalityId,
        generation: 'mutation_12345678',
        idempotencyKey: 'broadcasts:manual:11',
      }).name,
    ).toBe('dosvit/broadcasts.search-rebuild.requested')
    expect(
      broadcastsSearchProjectionRequestedDataSchema.safeParse({
        municipalityId,
        recordId,
        idempotencyKey: 'valid-key',
        broadcastTitle: 'must not cross the event boundary',
      }).success,
    ).toBe(false)
  })

  it('creates strict Appeals projection and rebuild events', () => {
    expect(
      createAppealsSearchProjectionRequestedEvent({
        municipalityId,
        recordId,
        idempotencyKey: 'appeal:11:version:4',
      }),
    ).toEqual({
      id: `appeals-project:${municipalityId}:appeal:11:version:4`,
      name: 'dosvit/appeals.search-projection.requested',
      data: {
        municipalityId,
        recordId,
        idempotencyKey: 'appeal:11:version:4',
      },
    })
    expect(
      createAppealsSearchRebuildRequestedEvent({
        municipalityId,
        generation: 'mutation_12345678',
        idempotencyKey: 'appeals:dictionary:11',
      }).name,
    ).toBe('dosvit/appeals.search-rebuild.requested')
    expect(
      appealsSearchProjectionRequestedDataSchema.safeParse({
        municipalityId,
        recordId,
        idempotencyKey: 'valid-key',
        authorEmail: 'must not cross the event boundary',
      }).success,
    ).toBe(false)
  })

  it('creates strict Petitions projection and rebuild events', () => {
    expect(
      createPetitionsSearchProjectionRequestedEvent({
        municipalityId,
        recordId,
        idempotencyKey: 'petition:11:version:4',
      }),
    ).toEqual({
      id: `petitions-project:${municipalityId}:petition:11:version:4`,
      name: 'dosvit/petitions.search-projection.requested',
      data: {
        municipalityId,
        recordId,
        idempotencyKey: 'petition:11:version:4',
      },
    })
    expect(
      createPetitionsSearchRebuildRequestedEvent({
        municipalityId,
        generation: 'mutation_12345678',
        idempotencyKey: 'petitions:dictionary:11',
      }).name,
    ).toBe('dosvit/petitions.search-rebuild.requested')
    expect(
      petitionsSearchProjectionRequestedDataSchema.safeParse({
        municipalityId,
        recordId,
        idempotencyKey: 'valid-key',
        signerEmail: 'must not cross the event boundary',
      }).success,
    ).toBe(false)
  })

  it('creates strict Jobs projection and rebuild events', () => {
    expect(
      createJobsSearchProjectionRequestedEvent({
        municipalityId,
        recordId,
        idempotencyKey: 'vacancy:11:version:4',
      }),
    ).toEqual({
      id: `jobs-project:${municipalityId}:vacancy:11:version:4`,
      name: 'dosvit/jobs.search-projection.requested',
      data: {
        municipalityId,
        recordId,
        idempotencyKey: 'vacancy:11:version:4',
      },
    })
    expect(
      createJobsSearchRebuildRequestedEvent({
        municipalityId,
        generation: 'mutation_12345678',
        idempotencyKey: 'jobs:dictionary:11',
      }).name,
    ).toBe('dosvit/jobs.search-rebuild.requested')
    expect(
      jobsSearchProjectionRequestedDataSchema.safeParse({
        municipalityId,
        recordId,
        idempotencyKey: 'valid-key',
        applicantEmail: 'must not cross the event boundary',
      }).success,
    ).toBe(false)
  })

  it('creates strict Investment Projects projection and rebuild events', () => {
    expect(
      createInvestmentProjectsSearchProjectionRequestedEvent({
        municipalityId,
        recordId,
        idempotencyKey: 'project:11:version:4',
      }),
    ).toEqual({
      id: `invest-projects-project:${municipalityId}:project:11:version:4`,
      name: 'dosvit/invest-projects.search-projection.requested',
      data: {
        municipalityId,
        recordId,
        idempotencyKey: 'project:11:version:4',
      },
    })
    expect(
      createInvestmentProjectsSearchRebuildRequestedEvent({
        municipalityId,
        generation: 'mutation_12345678',
        idempotencyKey: 'invest-projects:dictionary:11',
      }).name,
    ).toBe('dosvit/invest-projects.search-rebuild.requested')
    expect(
      investmentProjectsSearchProjectionRequestedDataSchema.safeParse({
        municipalityId,
        recordId,
        idempotencyKey: 'valid-key',
        objectDownloadUrl: 'must not cross the event boundary',
      }).success,
    ).toBe(false)
  })

  it('creates strict Survey projection and rebuild events', () => {
    expect(
      createSurveySearchProjectionRequestedEvent({
        municipalityId,
        recordId,
        idempotencyKey: 'survey:11:version:4',
      }).name,
    ).toBe('dosvit/survey.search-projection.requested')
    expect(
      createSurveySearchRebuildRequestedEvent({
        municipalityId,
        generation: 'mutation_12345678',
        idempotencyKey: 'survey:dictionary:11',
      }).name,
    ).toBe('dosvit/survey.search-rebuild.requested')
    expect(
      surveySearchProjectionRequestedDataSchema.safeParse({
        municipalityId,
        recordId,
        idempotencyKey: 'valid-key',
        freeTextAnswer: 'must not cross the event boundary',
      }).success,
    ).toBe(false)
  })

  it('creates strict Enterprises Registry projection and rebuild events', () => {
    expect(
      createEnterprisesRegistrySearchProjectionRequestedEvent({
        municipalityId,
        recordId,
        idempotencyKey: 'enterprise:11:version:4',
      }).name,
    ).toBe('dosvit/enterprises-registry.search-projection.requested')
    expect(
      createEnterprisesRegistrySearchRebuildRequestedEvent({
        municipalityId,
        generation: 'mutation_12345678',
        idempotencyKey: 'enterprises-registry:dictionary:11',
      }).name,
    ).toBe('dosvit/enterprises-registry.search-rebuild.requested')
    expect(
      enterprisesRegistrySearchProjectionRequestedDataSchema.safeParse({
        municipalityId,
        recordId,
        idempotencyKey: 'valid-key',
        managerPhone: 'must not cross the event boundary',
      }).success,
    ).toBe(false)
  })

  it('creates strict kind-aware Public Discussions projection and rebuild events', () => {
    expect(
      createPublicDiscussionsSearchProjectionRequestedEvent({
        municipalityId,
        kind: 'consultation',
        recordId,
        idempotencyKey: 'consultation:11:version:4',
      }),
    ).toEqual({
      id: `public-discussions-project:${municipalityId}:consultation:11:version:4`,
      name: 'dosvit/public-discussions.search-projection.requested',
      data: {
        municipalityId,
        kind: 'consultation',
        recordId,
        idempotencyKey: 'consultation:11:version:4',
      },
    })
    expect(
      createPublicDiscussionsSearchRebuildRequestedEvent({
        municipalityId,
        generation: 'mutation_12345678',
        idempotencyKey: 'public-discussions:dictionary:11',
      }).name,
    ).toBe('dosvit/public-discussions.search-rebuild.requested')
    expect(
      publicDiscussionsSearchProjectionRequestedDataSchema.safeParse({
        municipalityId,
        kind: 'comment',
        recordId,
        idempotencyKey: 'valid-key',
      }).success,
    ).toBe(false)
    expect(
      publicDiscussionsSearchProjectionRequestedDataSchema.safeParse({
        municipalityId,
        kind: 'act',
        recordId,
        idempotencyKey: 'valid-key',
        commentAuthor: 'must not cross the event boundary',
      }).success,
    ).toBe(false)
  })

  it('keeps notification events free of recipient and message content', () => {
    expect(
      createNotificationDeliveryRequestedEvent({
        municipalityId,
        requestId,
        idempotencyKey: 'notification:request:21',
      }),
    ).toEqual({
      id: `notification-delivery:${municipalityId}:notification:request:21`,
      name: 'dosvit/notification.delivery-requested',
      data: {
        municipalityId,
        requestId,
        idempotencyKey: 'notification:request:21',
      },
    })
    expect(
      notificationDeliveryRequestedDataSchema.safeParse({
        municipalityId,
        requestId,
        idempotencyKey: 'notification:request:21',
        recipientEmail: 'private@example.test',
      }).success,
    ).toBe(false)
  })

  it('keeps equal producer keys distinct across municipalities', () => {
    const input = {
      recordId,
      idempotencyKey: 'page:11:version:4',
    } as const

    const first = createStaticPageSearchProjectionRequestedEvent({
      ...input,
      municipalityId,
    })
    const second = createStaticPageSearchProjectionRequestedEvent({
      ...input,
      municipalityId: secondMunicipalityId,
    })

    expect(first.id).not.toBe(second.id)
    expect(first.id).toContain(municipalityId)
    expect(second.id).toContain(secondMunicipalityId)
  })

  it('rejects malformed and surplus event data at runtime', () => {
    expect(
      staticPageSearchProjectionRequestedDataSchema.safeParse({
        municipalityId,
        recordId: 'not-a-record-id',
        idempotencyKey: 'valid-key',
      }).success,
    ).toBe(false)
    expect(
      municipalityFeatureChangedDataSchema.safeParse({
        municipalityId,
        featureKey: 'static-pages',
        enabled: false,
        occurredAt: '2026-07-31T12:00:00+03:00',
        idempotencyKey: 'feature:static-pages:12',
        unexpected: true,
      }).success,
    ).toBe(false)
  })

  it('retains explicit municipality context on feature changes', () => {
    expect(
      createMunicipalityFeatureChangedEvent({
        municipalityId,
        featureKey: 'static-pages',
        enabled: false,
        occurredAt: '2026-07-31T12:00:00+03:00',
        idempotencyKey: 'feature:static-pages:12',
      }).data.municipalityId,
    ).toBe(municipalityId)
  })
})
