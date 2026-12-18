import {
  appealsSearchProjectionRequestedDataSchema,
  appealsSearchRebuildRequestedDataSchema,
  broadcastsSearchProjectionRequestedDataSchema,
  broadcastsSearchRebuildRequestedDataSchema,
  calendarSearchProjectionRequestedDataSchema,
  calendarSearchRebuildRequestedDataSchema,
  documentsBulkRequestedDataSchema,
  documentsSearchProjectionRequestedDataSchema,
  documentsSearchRebuildRequestedDataSchema,
  eDataSpendingSyncRequestedDataSchema,
  enterprisesRegistrySearchProjectionRequestedDataSchema,
  enterprisesRegistrySearchRebuildRequestedDataSchema,
  investmentProjectsSearchProjectionRequestedDataSchema,
  investmentProjectsSearchRebuildRequestedDataSchema,
  jobEventNames,
  jobsSearchProjectionRequestedDataSchema,
  jobsSearchRebuildRequestedDataSchema,
  municipalityFeatureChangedDataSchema,
  newsSearchProjectionRequestedDataSchema,
  newsSearchRebuildRequestedDataSchema,
  notificationDeliveryRequestedDataSchema,
  openBudgetSyncRequestedDataSchema,
  petitionsSearchProjectionRequestedDataSchema,
  petitionsSearchRebuildRequestedDataSchema,
  prozorroTendersSyncRequestedDataSchema,
  publicDiscussionsSearchProjectionRequestedDataSchema,
  publicDiscussionsSearchRebuildRequestedDataSchema,
  servicesSearchProjectionRequestedDataSchema,
  servicesSearchRebuildRequestedDataSchema,
  staticPageSearchProjectionRequestedDataSchema,
  staticPagesSearchRebuildRequestedDataSchema,
  surveySearchProjectionRequestedDataSchema,
  surveySearchRebuildRequestedDataSchema,
} from '@dosvit/job-events'
import { eventType } from 'inngest'

const eventVersion = '2026-07-31.1'

export const appealsSearchProjectionRequestedEvent = eventType(
  jobEventNames.appealsSearchProjectionRequested,
  {
    schema: appealsSearchProjectionRequestedDataSchema,
    version: eventVersion,
  },
)

export const appealsSearchRebuildRequestedEvent = eventType(
  jobEventNames.appealsSearchRebuildRequested,
  {
    schema: appealsSearchRebuildRequestedDataSchema,
    version: eventVersion,
  },
)

export const broadcastsSearchProjectionRequestedEvent = eventType(
  jobEventNames.broadcastsSearchProjectionRequested,
  {
    schema: broadcastsSearchProjectionRequestedDataSchema,
    version: eventVersion,
  },
)

export const broadcastsSearchRebuildRequestedEvent = eventType(
  jobEventNames.broadcastsSearchRebuildRequested,
  {
    schema: broadcastsSearchRebuildRequestedDataSchema,
    version: eventVersion,
  },
)

export const calendarSearchProjectionRequestedEvent = eventType(
  jobEventNames.calendarSearchProjectionRequested,
  {
    schema: calendarSearchProjectionRequestedDataSchema,
    version: eventVersion,
  },
)

export const calendarSearchRebuildRequestedEvent = eventType(
  jobEventNames.calendarSearchRebuildRequested,
  {
    schema: calendarSearchRebuildRequestedDataSchema,
    version: eventVersion,
  },
)

export const documentsSearchProjectionRequestedEvent = eventType(
  jobEventNames.documentsSearchProjectionRequested,
  {
    schema: documentsSearchProjectionRequestedDataSchema,
    version: eventVersion,
  },
)

export const documentsSearchRebuildRequestedEvent = eventType(
  jobEventNames.documentsSearchRebuildRequested,
  {
    schema: documentsSearchRebuildRequestedDataSchema,
    version: eventVersion,
  },
)

export const documentsBulkRequestedEvent = eventType(
  jobEventNames.documentsBulkRequested,
  {
    schema: documentsBulkRequestedDataSchema,
    version: eventVersion,
  },
)

export const servicesSearchProjectionRequestedEvent = eventType(
  jobEventNames.servicesSearchProjectionRequested,
  {
    schema: servicesSearchProjectionRequestedDataSchema,
    version: eventVersion,
  },
)

export const servicesSearchRebuildRequestedEvent = eventType(
  jobEventNames.servicesSearchRebuildRequested,
  {
    schema: servicesSearchRebuildRequestedDataSchema,
    version: eventVersion,
  },
)

export const newsSearchProjectionRequestedEvent = eventType(
  jobEventNames.newsSearchProjectionRequested,
  {
    schema: newsSearchProjectionRequestedDataSchema,
    version: eventVersion,
  },
)

export const newsSearchRebuildRequestedEvent = eventType(
  jobEventNames.newsSearchRebuildRequested,
  {
    schema: newsSearchRebuildRequestedDataSchema,
    version: eventVersion,
  },
)

export const staticPageSearchProjectionRequestedEvent = eventType(
  jobEventNames.staticPageSearchProjectionRequested,
  {
    schema: staticPageSearchProjectionRequestedDataSchema,
    version: eventVersion,
  },
)

export const staticPagesSearchRebuildRequestedEvent = eventType(
  jobEventNames.staticPagesSearchRebuildRequested,
  {
    schema: staticPagesSearchRebuildRequestedDataSchema,
    version: eventVersion,
  },
)

export const municipalityFeatureChangedEvent = eventType(
  jobEventNames.municipalityFeatureChanged,
  {
    schema: municipalityFeatureChangedDataSchema,
    version: eventVersion,
  },
)

export const notificationDeliveryRequestedEvent = eventType(
  jobEventNames.notificationDeliveryRequested,
  {
    schema: notificationDeliveryRequestedDataSchema,
    version: eventVersion,
  },
)

export const petitionsSearchProjectionRequestedEvent = eventType(
  jobEventNames.petitionsSearchProjectionRequested,
  {
    schema: petitionsSearchProjectionRequestedDataSchema,
    version: eventVersion,
  },
)

export const petitionsSearchRebuildRequestedEvent = eventType(
  jobEventNames.petitionsSearchRebuildRequested,
  {
    schema: petitionsSearchRebuildRequestedDataSchema,
    version: eventVersion,
  },
)

export const jobsSearchProjectionRequestedEvent = eventType(
  jobEventNames.jobsSearchProjectionRequested,
  {
    schema: jobsSearchProjectionRequestedDataSchema,
    version: eventVersion,
  },
)

export const jobsSearchRebuildRequestedEvent = eventType(
  jobEventNames.jobsSearchRebuildRequested,
  {
    schema: jobsSearchRebuildRequestedDataSchema,
    version: eventVersion,
  },
)

export const investmentProjectsSearchProjectionRequestedEvent = eventType(
  jobEventNames.investmentProjectsSearchProjectionRequested,
  {
    schema: investmentProjectsSearchProjectionRequestedDataSchema,
    version: eventVersion,
  },
)

export const investmentProjectsSearchRebuildRequestedEvent = eventType(
  jobEventNames.investmentProjectsSearchRebuildRequested,
  {
    schema: investmentProjectsSearchRebuildRequestedDataSchema,
    version: eventVersion,
  },
)

export const surveySearchProjectionRequestedEvent = eventType(
  jobEventNames.surveySearchProjectionRequested,
  {
    schema: surveySearchProjectionRequestedDataSchema,
    version: eventVersion,
  },
)

export const surveySearchRebuildRequestedEvent = eventType(
  jobEventNames.surveySearchRebuildRequested,
  {
    schema: surveySearchRebuildRequestedDataSchema,
    version: eventVersion,
  },
)

export const enterprisesRegistrySearchProjectionRequestedEvent = eventType(
  jobEventNames.enterprisesRegistrySearchProjectionRequested,
  {
    schema: enterprisesRegistrySearchProjectionRequestedDataSchema,
    version: eventVersion,
  },
)

export const enterprisesRegistrySearchRebuildRequestedEvent = eventType(
  jobEventNames.enterprisesRegistrySearchRebuildRequested,
  {
    schema: enterprisesRegistrySearchRebuildRequestedDataSchema,
    version: eventVersion,
  },
)

export const publicDiscussionsSearchProjectionRequestedEvent = eventType(
  jobEventNames.publicDiscussionsSearchProjectionRequested,
  {
    schema: publicDiscussionsSearchProjectionRequestedDataSchema,
    version: eventVersion,
  },
)

export const publicDiscussionsSearchRebuildRequestedEvent = eventType(
  jobEventNames.publicDiscussionsSearchRebuildRequested,
  {
    schema: publicDiscussionsSearchRebuildRequestedDataSchema,
    version: eventVersion,
  },
)

export const prozorroTendersSyncRequestedEvent = eventType(
  jobEventNames.prozorroTendersSyncRequested,
  {
    schema: prozorroTendersSyncRequestedDataSchema,
    version: eventVersion,
  },
)

export const eDataSpendingSyncRequestedEvent = eventType(
  jobEventNames.eDataSpendingSyncRequested,
  {
    schema: eDataSpendingSyncRequestedDataSchema,
    version: eventVersion,
  },
)

export const openBudgetSyncRequestedEvent = eventType(
  jobEventNames.openBudgetSyncRequested,
  {
    schema: openBudgetSyncRequestedDataSchema,
    version: eventVersion,
  },
)
