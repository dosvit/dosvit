export const jobsFunctionIds = {
  appealsNotificationReconciliation:
    'appeals-notification-delivery-reconciliation-v1',
  appealsRecordProjection: 'appeals-search-project-record-v1',
  appealsFeatureChange: 'appeals-search-feature-change-v1',
  appealsPeriodicRebuild: 'appeals-search-periodic-rebuild-v1',
  appealsRebuild: 'appeals-search-rebuild-v1',
  petitionsRecordProjection: 'petitions-search-project-record-v1',
  petitionsFeatureChange: 'petitions-search-feature-change-v1',
  petitionsPeriodicRebuild: 'petitions-search-periodic-rebuild-v1',
  petitionsRebuild: 'petitions-search-rebuild-v1',
  jobsVacancyProjection: 'jobs-feature-search-project-record-v1',
  jobsFeatureChange: 'jobs-feature-search-feature-change-v1',
  jobsPeriodicRebuild: 'jobs-feature-search-periodic-rebuild-v1',
  jobsRebuild: 'jobs-feature-search-rebuild-v1',
  investmentProjectsProjectProjection:
    'investment-projects-search-project-record-v1',
  investmentProjectsFeatureChange:
    'investment-projects-search-feature-change-v1',
  investmentProjectsPeriodicRebuild:
    'investment-projects-search-periodic-rebuild-v1',
  investmentProjectsRebuild: 'investment-projects-search-rebuild-v1',
  surveyRecordProjection: 'survey-search-project-record-v1',
  surveyFeatureChange: 'survey-search-feature-change-v1',
  surveyLifecycleReconciliation: 'survey-lifecycle-reconciliation-v1',
  surveyNotificationReconciliation:
    'survey-notification-outbox-reconciliation-v1',
  surveyPeriodicRebuild: 'survey-search-periodic-rebuild-v1',
  surveyRebuild: 'survey-search-rebuild-v1',
  enterprisesRegistryEnterpriseProjection:
    'enterprises-registry-search-project-record-v1',
  enterprisesRegistryFeatureChange:
    'enterprises-registry-search-feature-change-v1',
  enterprisesRegistryPeriodicRebuild:
    'enterprises-registry-search-periodic-rebuild-v1',
  enterprisesRegistryRebuild: 'enterprises-registry-search-rebuild-v1',
  publicDiscussionsRecordProjection:
    'public-discussions-search-project-record-v1',
  publicDiscussionsFeatureChange: 'public-discussions-search-feature-change-v1',
  publicDiscussionsLifecycleReconciliation:
    'public-discussions-lifecycle-reconciliation-v1',
  publicDiscussionsNotificationReconciliation:
    'public-discussions-notification-outbox-reconciliation-v1',
  publicDiscussionsPeriodicRebuild:
    'public-discussions-search-periodic-rebuild-v1',
  publicDiscussionsRebuild: 'public-discussions-search-rebuild-v1',
  broadcastsVideoProjection: 'broadcasts-search-project-record-v1',
  broadcastsFeatureChange: 'broadcasts-search-feature-change-v1',
  broadcastsPeriodicRebuild: 'broadcasts-search-periodic-rebuild-v1',
  broadcastsRebuild: 'broadcasts-search-rebuild-v1',
  calendarEventProjection: 'calendar-search-project-record-v1',
  calendarFeatureChange: 'calendar-search-feature-change-v1',
  calendarPeriodicRebuild: 'calendar-search-periodic-rebuild-v1',
  calendarRebuild: 'calendar-search-rebuild-v1',
  documentsDocumentProjection: 'documents-search-project-record-v1',
  documentsBulk: 'documents-bulk-process-v1',
  documentsFeatureChange: 'documents-search-feature-change-v1',
  documentsPeriodicRebuild: 'documents-search-periodic-rebuild-v1',
  documentsRebuild: 'documents-search-rebuild-v1',
  servicesItemProjection: 'services-search-project-record-v1',
  servicesFeatureChange: 'services-search-feature-change-v1',
  servicesPeriodicRebuild: 'services-search-periodic-rebuild-v1',
  servicesRebuild: 'services-search-rebuild-v1',
  newsArticleProjection: 'news-search-project-record-v1',
  newsFeatureChange: 'news-search-feature-change-v1',
  newsPeriodicRebuild: 'news-search-periodic-rebuild-v1',
  newsRebuild: 'news-search-rebuild-v1',
  staticPageProjection: 'static-pages-search-project-record-v1',
  staticPagesFeatureChange: 'static-pages-search-feature-change-v1',
  staticPagesPeriodicRebuild: 'static-pages-search-periodic-rebuild-v1',
  staticPagesRebuild: 'static-pages-search-rebuild-v1',
  petitionNotificationReconciliation:
    'petitions-notification-outbox-reconciliation-v1',
  petitionDeadlineReconciliation: 'petitions-deadline-reconciliation-v1',
  jobsNotificationReconciliation: 'jobs-notification-outbox-reconciliation-v1',
  notificationDelivery: 'notification-delivery-v1',
  notificationQueueObservation: 'notification-queue-observation-v1',
  privateExportCleanup: 'private-export-cleanup-v1',
  prozorroTendersSynchronization: 'prozorro-tenders-synchronization-v1',
  prozorroTendersPeriodicSynchronization:
    'prozorro-tenders-periodic-synchronization-v1',
  eDataSpendingSynchronization: 'e-data-spending-synchronization-v1',
  eDataSpendingPeriodicSynchronization:
    'e-data-spending-periodic-synchronization-v1',
  openBudgetSynchronization: 'open-budget-synchronization-v1',
  openBudgetPeriodicSynchronization: 'open-budget-periodic-synchronization-v1',
} as const

export type JobsFunctionId =
  (typeof jobsFunctionIds)[keyof typeof jobsFunctionIds]
