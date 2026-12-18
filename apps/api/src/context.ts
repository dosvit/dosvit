import type {
  AppealsRepository,
  AppealsSearchPublisher,
} from '@dosvit/appeals/server'
import type { OrganizationMembershipPort } from '@dosvit/auth-logto/organization-membership'
import type {
  BroadcastsRepository,
  BroadcastsSearchPublisher,
} from '@dosvit/broadcasts/server'
import type { BudgetSimulatorRepository } from '@dosvit/budget-simulator/server'
import type {
  CalendarRepository,
  CalendarSearchPublisher,
} from '@dosvit/calendar/server'
import type {
  CommunityStructureDocumentResolver,
  CommunityStructureRepository,
} from '@dosvit/community-structure/server'
import type { EconomicProfileCoreProjection } from '@dosvit/contracts/economic-profile'
import type { ReadyStoredObject } from '@dosvit/contracts/stored-objects'
import type { LogtoMembershipOperationRepository } from '@dosvit/database/logto-membership-operations'
import type { PlatformAdministrationRepository } from '@dosvit/database/platform-administration'
import type {
  MunicipalityFeatureConfigureNavigationInput,
  MunicipalityFeatureConfigureNavigationResult,
  MunicipalityFeatureMutation,
  MunicipalityFeatureSetEnabledResult,
  MunicipalityFeatureSnapshot,
  MunicipalityLegacyRoute,
} from '@dosvit/database/runtime'
import type {
  DocumentsBulkPublisher,
  DocumentsDownloadSigner,
  DocumentsRepository,
  DocumentsSearchPublisher,
} from '@dosvit/documents/server'
import type {
  EDataSpendingRepository,
  EDataSpendingSyncPublisher,
} from '@dosvit/e-data-spending/server'
import type { EconomicProfileRepository } from '@dosvit/economic-profile/server'
import type {
  EnterprisesRegistryDocumentResolver,
  EnterprisesRegistryRepository,
  EnterprisesRegistrySearchPublisher,
} from '@dosvit/enterprises-registry/server'
import type { GenderEqualityRepository } from '@dosvit/gender-equality/server'
import type {
  InvestmentProjectsRepository,
  InvestmentProjectsSearchPublisher,
} from '@dosvit/invest-projects/server'
import type {
  JobsRepository,
  JobsSearchPublisher,
} from '@dosvit/jobs-feature/server'
import type {
  LandingCurrentHeadProvider,
  LandingRepository,
} from '@dosvit/landing/server'
import type { LinksRepository } from '@dosvit/links/server'
import type { MemberProfileServerContext } from '@dosvit/member-profile/server'
import type { MunicipalityProfileServerContext } from '@dosvit/municipality-profile/server'
import type { NewsRepository, NewsSearchPublisher } from '@dosvit/news/server'
import type { NotificationAdministrationRepository } from '@dosvit/notification-delivery/administration'
import type {
  OpenBudgetDownloadSigner,
  OpenBudgetRepository,
  OpenBudgetSyncPublisher,
} from '@dosvit/open-budget/server'
import type { ParticipationBudgetRepository } from '@dosvit/participation-budget/server'
import type {
  PetitionsRepository,
  PetitionsSearchPublisher,
} from '@dosvit/petitions/server'
import type { ProzorroTendersRepository } from '@dosvit/prozorro-tenders/server'
import type {
  PublicDiscussionsRepository,
  PublicDiscussionsSearchPublisher,
} from '@dosvit/public-discussions/server'
import type { MeilisearchClient } from '@dosvit/search-meilisearch'
import type {
  ServicesDownloadSigner,
  ServicesRepository,
  ServicesSearchPublisher,
} from '@dosvit/services/server'
import type { StaffProfileServerContext } from '@dosvit/staff-profile/server'
import type {
  StaticPagesDownloadSigner,
  StaticPagesRepository,
  StaticPagesSearchPublisher,
} from '@dosvit/static-pages/server'
import type {
  SurveyRepository,
  SurveySearchPublisher,
} from '@dosvit/survey/server'

import type { GeocodingGateway } from './geocoding-gateway'
import type { MunicipalityFeaturePublisher } from './municipality-feature-publisher'

export type StoredObjectUploader = {
  readonly upload: (
    ownerFeature: ReadyStoredObject['ownerFeature'],
    file: File,
    occurredAt: Date,
  ) => Promise<ReadyStoredObject>
}

export type MunicipalityFeatureRepository = {
  readonly list: () => Promise<MunicipalityFeatureSnapshot>
  readonly configureNavigation: (
    input: MunicipalityFeatureConfigureNavigationInput,
    mutation: MunicipalityFeatureMutation,
  ) => Promise<MunicipalityFeatureConfigureNavigationResult>
  readonly setEnabled: (
    input: {
      readonly featureKey: string
      readonly enabled: boolean
      readonly expectedRevision: number | null
    },
    mutation: MunicipalityFeatureMutation,
  ) => Promise<MunicipalityFeatureSetEnabledResult>
}

export type MunicipalityLegacyRouteRepository = {
  readonly find: (fromPath: string) => Promise<MunicipalityLegacyRoute | null>
}

export type AuthenticatedActor = {
  readonly tokenKind: 'organization-access-token' | 'admin-id-token'
  readonly authorizationKind: 'municipality' | 'platform'
  readonly actorId: string
  readonly displayName: string | null
  readonly email: string | null
  readonly phone: string | null
  readonly subject: string
  readonly organizationId: string
  readonly scopes: readonly string[]
}

export type ResolvedMunicipality = {
  readonly id: string
  readonly key: string
  readonly name: string
  readonly shortName: string
  readonly regionName: string
  readonly timezone: string
  readonly locale: 'uk-UA'
  readonly theme: string
  readonly hostname: string
  readonly organizationId: string | null
  readonly branding: {
    readonly metaTitle: string | null
    readonly metaDescription: string | null
    readonly logoUrl: string | null
    readonly shareImageUrl: string | null
  }
  readonly menuEnabled: boolean
  readonly defaultFeatureKey: string
  readonly enabledFeatures: readonly {
    readonly key: string
    readonly navigationEnabled: boolean
    readonly navigationOrder: number
    readonly adminNavigationEnabled?: boolean
    readonly extendedNavigationEnabled?: boolean
    readonly extendedNavigationOrder?: number | null
  }[]
  readonly enabledFeatureKeys: readonly string[]
  readonly availableFeatureKeys: readonly string[]
}

/**
 * The API host composes core request state with each installed feature's
 * dependencies. Database credentials and tenant routes stay outside this
 * request-facing type.
 */
export type Context = Omit<
  MunicipalityProfileServerContext,
  'actor' | 'municipality'
> &
  Omit<MemberProfileServerContext, 'actor' | 'municipality'> &
  Omit<StaffProfileServerContext, 'actor' | 'municipality'> & {
    readonly actor: AuthenticatedActor | null
    readonly importMunicipality?: import('./municipality-import/service').MunicipalityImport
    readonly municipality: ResolvedMunicipality
    readonly requestId: string
    readonly now: Date
    readonly municipalityFeatureRepository: MunicipalityFeatureRepository
    readonly platformAdministrationRepository: PlatformAdministrationRepository
    readonly municipalityLegacyRouteRepository: MunicipalityLegacyRouteRepository
    readonly municipalityFeaturePublisher?: MunicipalityFeaturePublisher
    readonly organizationMembership?: OrganizationMembershipPort
    readonly logtoMembershipOperationRepository?: LogtoMembershipOperationRepository
    readonly appealsRepository: AppealsRepository
    readonly appealsSearchPublisher?: AppealsSearchPublisher
    readonly broadcastsRepository: BroadcastsRepository
    readonly broadcastsSearchPublisher?: BroadcastsSearchPublisher
    readonly budgetSimulatorRepository: BudgetSimulatorRepository
    readonly calendarRepository: CalendarRepository
    readonly calendarSearchPublisher?: CalendarSearchPublisher
    readonly communityStructureRepository: CommunityStructureRepository
    readonly communityStructureDocumentResolver?: CommunityStructureDocumentResolver
    readonly documentsRepository: DocumentsRepository
    readonly documentsBulkPublisher?: DocumentsBulkPublisher
    readonly documentsSearchPublisher?: DocumentsSearchPublisher
    readonly eDataSpendingFreshnessWindowMilliseconds: number | null
    readonly eDataSpendingRepository: EDataSpendingRepository
    readonly eDataSpendingSyncPublisher?: EDataSpendingSyncPublisher
    readonly economicProfileRepository: EconomicProfileRepository
    readonly coreProjection: EconomicProfileCoreProjection
    readonly enterprisesRegistryRepository: EnterprisesRegistryRepository
    readonly enterprisesRegistryDocumentResolver?: EnterprisesRegistryDocumentResolver
    readonly enterprisesRegistrySearchPublisher?: EnterprisesRegistrySearchPublisher
    readonly genderEqualityRepository: GenderEqualityRepository
    readonly geocodingGateway?: GeocodingGateway
    readonly landingRepository: LandingRepository
    readonly landingCurrentHead: LandingCurrentHeadProvider
    readonly investmentProjectsRepository: InvestmentProjectsRepository
    readonly investmentProjectsSearchPublisher?: InvestmentProjectsSearchPublisher
    readonly jobsRepository: JobsRepository
    readonly jobsSearchPublisher?: JobsSearchPublisher
    readonly linksRepository: LinksRepository
    readonly newsRepository: NewsRepository
    readonly newsSearchPublisher?: NewsSearchPublisher
    readonly notificationAdministrationRepository?: NotificationAdministrationRepository
    readonly openBudgetRepository: OpenBudgetRepository
    readonly openBudgetDownloadSigner?: OpenBudgetDownloadSigner
    readonly openBudgetSyncPublisher?: OpenBudgetSyncPublisher
    readonly participationBudgetRepository: ParticipationBudgetRepository
    readonly petitionsRepository: PetitionsRepository
    readonly petitionsSearchPublisher?: PetitionsSearchPublisher
    readonly publicDiscussionsRepository: PublicDiscussionsRepository
    readonly publicDiscussionsSearchPublisher?: PublicDiscussionsSearchPublisher
    readonly prozorroTendersRepository: ProzorroTendersRepository
    readonly publicSearchClient?: Pick<
      MeilisearchClient,
      'searchPublicFederated'
    >
    readonly servicesRepository: ServicesRepository
    readonly servicesSearchPublisher?: ServicesSearchPublisher
    readonly staticPagesRepository: StaticPagesRepository
    readonly surveyRepository: SurveyRepository
    readonly surveySearchPublisher?: SurveySearchPublisher
    readonly staticPagesSearchPublisher?: StaticPagesSearchPublisher
    readonly documentsDownloadSigner?: DocumentsDownloadSigner
    readonly servicesDownloadSigner?: ServicesDownloadSigner
    readonly staticPagesDownloadSigner?: StaticPagesDownloadSigner
    readonly storedObjectUploader?: StoredObjectUploader
  }
