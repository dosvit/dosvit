import {
  type AppealMemberProfile,
  type AppealsRepository,
  type AppealsSearchPublisher,
  createDrizzleAppealsRepository,
} from '@dosvit/appeals/server'
import type { OrganizationMembershipPort } from '@dosvit/auth-logto/organization-membership'
import {
  type BroadcastsRepository,
  type BroadcastsSearchPublisher,
  createDrizzleBroadcastsRepository,
} from '@dosvit/broadcasts/server'
import {
  type BudgetSimulatorRepository,
  createDrizzleBudgetSimulatorRepository,
} from '@dosvit/budget-simulator/server'
import {
  type CalendarRepository,
  type CalendarSearchPublisher,
  createDrizzleCalendarRepository,
} from '@dosvit/calendar/server'
import { calendarEvents } from '@dosvit/calendar/server/schema'
import { communityStructurePublicUnitPath } from '@dosvit/community-structure/definition'
import {
  type CommunityStructureDocumentResolver,
  type CommunityStructureRepository,
  createDrizzleCommunityStructureRepository,
} from '@dosvit/community-structure/server'
import {
  communityStructureElectedTerms,
  communityStructureUnits,
} from '@dosvit/community-structure/server/schema'
import {
  type EconomicProfileCoreProjection,
  economicProfileCoreProjectionSchema,
} from '@dosvit/contracts/economic-profile'
import type { MemberProfile } from '@dosvit/contracts/member-profile'
import type { ReadyStoredObject } from '@dosvit/contracts/stored-objects'
import { createTenantAuditEventRepository } from '@dosvit/database/audit'
import {
  buildDatabaseUrl,
  loadLocalDatabaseConfig,
} from '@dosvit/database/local-config'
import {
  createDrizzleMemberProfileRepository,
  type MemberProfileRepository,
  type WorkflowMemberProfile,
} from '@dosvit/database/member-profiles'
import {
  createMunicipalityDatabaseRuntime,
  type MunicipalityDatabaseRuntime,
  type ReadyMunicipality,
} from '@dosvit/database/runtime'
import {
  createDrizzleStaffProfileRepository,
  type StaffProfileRepository,
} from '@dosvit/database/staff-profiles'
import { createTenantActorProjectionRepository } from '@dosvit/database/tenant-actors'
import { storedObjects } from '@dosvit/database/tenant-schema'
import {
  createDrizzleDocumentsRepository,
  type DocumentsBulkPublisher,
  type DocumentsDownloadSigner,
  type DocumentsRepository,
  type DocumentsSearchPublisher,
} from '@dosvit/documents/server'
import {
  createDrizzleEDataSpendingRepository,
  type EDataSpendingRepository,
  type EDataSpendingSyncPublisher,
} from '@dosvit/e-data-spending/server'
import {
  createDrizzleEconomicProfileRepository,
  type EconomicProfileRepository,
} from '@dosvit/economic-profile/server'
import {
  createDrizzleEnterprisesRegistryRepository,
  type EnterprisesRegistryDocumentResolver,
  type EnterprisesRegistryRepository,
  type EnterprisesRegistrySearchPublisher,
} from '@dosvit/enterprises-registry/server'
import {
  createDrizzleGenderEqualityRepository,
  type GenderEqualityRepository,
} from '@dosvit/gender-equality/server'
import { genderEqualitySettings } from '@dosvit/gender-equality/server/schema'
import {
  createDrizzleInvestmentProjectsRepository,
  type InvestmentProjectsRepository,
  type InvestmentProjectsSearchPublisher,
} from '@dosvit/invest-projects/server'
import {
  createDrizzleJobsRepository,
  type JobMemberProfile,
  type JobsRepository,
  type JobsSearchPublisher,
} from '@dosvit/jobs-feature/server'
import {
  createDrizzleLandingRepository,
  type LandingCurrentHeadProvider,
  type LandingRepository,
} from '@dosvit/landing/server'
import {
  createDrizzleLinksRepository,
  type LinksRepository,
} from '@dosvit/links/server'
import {
  createDrizzleMunicipalityHeadReader,
  createDrizzleMunicipalityProfileRepository,
  type MunicipalityFeedbackDownloadSigner,
  type MunicipalityFeedbackUploader,
  type MunicipalityHeadReader,
  type MunicipalityProfileRepository,
} from '@dosvit/municipality-profile/server'
import {
  createDrizzleNewsRepository,
  type NewsRepository,
  type NewsSearchPublisher,
} from '@dosvit/news/server'
import {
  createDrizzleNotificationAdministrationRepository,
  type NotificationAdministrationRepository,
} from '@dosvit/notification-delivery/administration'
import {
  createDrizzleOpenBudgetRepository,
  type OpenBudgetDownloadSigner,
  type OpenBudgetRepository,
  type OpenBudgetSyncPublisher,
} from '@dosvit/open-budget/server'
import {
  createDrizzleParticipationBudgetRepository,
  type ParticipationBudgetRepository,
} from '@dosvit/participation-budget/server'
import {
  createDrizzlePetitionsRepository,
  type PetitionMemberProfile,
  type PetitionsRepository,
  type PetitionsSearchPublisher,
} from '@dosvit/petitions/server'
import { createDrizzlePrivateExportWriter } from '@dosvit/private-exports/drizzle'
import {
  createDrizzleProzorroTendersRepository,
  type ProzorroTendersRepository,
} from '@dosvit/prozorro-tenders/server'
import {
  createDrizzlePublicDiscussionsRepository,
  type PublicDiscussionsRepository,
  type PublicDiscussionsSearchPublisher,
} from '@dosvit/public-discussions/server'
import type { MeilisearchClient } from '@dosvit/search-meilisearch'
import {
  createDrizzleServicesRepository,
  type ServicesDownloadSigner,
  type ServicesRepository,
  type ServicesSearchPublisher,
} from '@dosvit/services/server'
import { serviceCatalogSections } from '@dosvit/services/server/schema'
import {
  createDrizzleStaticPagesRepository,
  type StaticPagesDownloadSigner,
  type StaticPagesRepository,
  type StaticPagesSearchPublisher,
} from '@dosvit/static-pages/server'
import type { ImagorConfig } from '@dosvit/storage/config'
import { createImagorUrl } from '@dosvit/storage/imagor'
import type { ObjectStorage } from '@dosvit/storage/object-storage'
import {
  createDrizzleStoredObjectRepository,
  createStoredObjectUploadService,
} from '@dosvit/stored-objects/server'
import {
  createDrizzleSurveyRepository,
  type SurveyRepository,
  type SurveySearchPublisher,
} from '@dosvit/survey/server'
import { and, asc, eq, gte, inArray, isNull, lte, or, sql } from 'drizzle-orm'
import {
  type BrowserRegressionPresentationAliases,
  resolveBrowserRegressionMunicipality,
} from './browser-regression-presentation'
import type {
  AuthenticatedActor,
  Context,
  StoredObjectUploader,
} from './context'
import type { GeocodingGateway } from './geocoding-gateway'
import type { MunicipalityFeaturePublisher } from './municipality-feature-publisher'
import { replaceMunicipalityData } from './municipality-import/service'
import {
  type RequestTokenVerifiers,
  resolveRequestActor,
  type VerifiedRequestActor,
} from './request-auth'

export const municipalityHostnameHeader = 'x-dosvit-municipality-host'

const availableFeatureKeys = [
  'appeals',
  'broadcasts',
  'budget-simulator',
  'calendar',
  'community-structure',
  'documents',
  'e-data-spending',
  'economic-profile',
  'enterprises-registry',
  'gender-equality',
  'landing',
  'invest-projects',
  'jobs',
  'links',
  'municipality-profile',
  'news',
  'open-budget',
  'participation-budget',
  'petitions',
  'public-discussions',
  'prozorro-tenders',
  'services',
  'static-pages',
  'survey',
] as const

export class MunicipalityNotFoundError extends Error {
  constructor() {
    super('Municipality was not found for the request hostname.')
    this.name = 'MunicipalityNotFoundError'
  }
}

const createMunicipalityFeatureRepository = (
  runtime: MunicipalityDatabaseRuntime,
  municipality: ReadyMunicipality,
): Context['municipalityFeatureRepository'] => ({
  list: () =>
    runtime.listMunicipalityFeatures(municipality.id, availableFeatureKeys),
  configureNavigation: (input, mutation) =>
    runtime.configureMunicipalityFeatureNavigation(
      municipality.id,
      municipality.logtoOrganizationId,
      availableFeatureKeys,
      input,
      mutation,
    ),
  setEnabled: (input, mutation) =>
    runtime.setMunicipalityFeatureEnabled(
      municipality.id,
      municipality.logtoOrganizationId,
      availableFeatureKeys,
      input,
      mutation,
    ),
})

const createMunicipalityAuditWriter = (
  database: Parameters<typeof createTenantAuditEventRepository>[0],
  municipality: ReadyMunicipality,
) => {
  if (!municipality.logtoOrganizationId) {
    throw new Error(
      `Municipality ${municipality.id} has no organization for authenticated audit`,
    )
  }

  return createTenantAuditEventRepository(database, {
    municipalityId: municipality.id,
    organizationId: municipality.logtoOrganizationId,
  })
}

const createMemberProfileRepository = (
  runtime: MunicipalityDatabaseRuntime,
  municipality: ReadyMunicipality,
): MemberProfileRepository => {
  const organizationId =
    municipality.logtoOrganizationId ?? 'unconfigured-municipality'
  const withRepository = <Result>(
    operation: (repository: MemberProfileRepository) => Promise<Result>,
  ): Promise<Result> =>
    runtime.withTenantDatabase(municipality, (database) =>
      operation(
        createDrizzleMemberProfileRepository(
          database,
          { municipalityId: municipality.id, organizationId },
          (transaction) =>
            createMunicipalityAuditWriter(transaction, municipality),
        ),
      ),
    )

  return {
    ensureForActor: (actorId, mutation) =>
      withRepository((repository) =>
        repository.ensureForActor(actorId, mutation),
      ),
    findByActorId: (actorId) =>
      withRepository((repository) => repository.findByActorId(actorId)),
    findForWorkflow: (memberProfileId) =>
      withRepository((repository) =>
        repository.findForWorkflow(memberProfileId),
      ),
    updateForActor: (actorId, input, mutation) =>
      withRepository((repository) =>
        repository.updateForActor(actorId, input, mutation),
      ),
    search: (input) => withRepository((repository) => repository.search(input)),
  }
}

const createStaffProfileRepository = (
  runtime: MunicipalityDatabaseRuntime,
  municipality: ReadyMunicipality,
): StaffProfileRepository => {
  const organizationId =
    municipality.logtoOrganizationId ?? 'unconfigured-municipality'
  const withRepository = <Result>(
    operation: (repository: StaffProfileRepository) => Promise<Result>,
  ): Promise<Result> =>
    runtime.withTenantDatabase(municipality, (database) =>
      operation(
        createDrizzleStaffProfileRepository(
          database,
          { municipalityId: municipality.id, organizationId },
          (transaction) =>
            createMunicipalityAuditWriter(transaction, municipality),
        ),
      ),
    )

  return {
    ensureForActor: (actorId, mutation) =>
      withRepository((repository) =>
        repository.ensureForActor(actorId, mutation),
      ),
    findByActorId: (actorId) =>
      withRepository((repository) => repository.findByActorId(actorId)),
    updateForActor: (actorId, input, mutation) =>
      withRepository((repository) =>
        repository.updateForActor(actorId, input, mutation),
      ),
  }
}

const createMunicipalityProfileRepository = (
  runtime: MunicipalityDatabaseRuntime,
  municipality: ReadyMunicipality,
): MunicipalityProfileRepository => {
  const withRepository = <Result>(
    operation: (repository: MunicipalityProfileRepository) => Promise<Result>,
  ): Promise<Result> =>
    runtime.withTenantDatabase(municipality, (database) =>
      operation(
        createDrizzleMunicipalityProfileRepository(
          database,
          municipality.id,
          (transaction) =>
            createMunicipalityAuditWriter(transaction, municipality),
        ),
      ),
    )

  return {
    get: () => withRepository((repository) => repository.get()),
    update: (profile, mutation) =>
      withRepository((repository) => repository.update(profile, mutation)),
    submitFeedback: (input, submission) =>
      withRepository((repository) =>
        repository.submitFeedback(input, submission),
      ),
    listFeedback: (input) =>
      withRepository((repository) => repository.listFeedback(input)),
    findFeedback: (id) =>
      withRepository((repository) => repository.findFeedback(id)),
    updateFeedback: (input, mutation) =>
      withRepository((repository) =>
        repository.updateFeedback(input, mutation),
      ),
    findFeedbackAttachment: (id) =>
      withRepository((repository) => repository.findFeedbackAttachment(id)),
  }
}

const createNotificationAdministrationRepository = (
  runtime: MunicipalityDatabaseRuntime,
  municipality: ReadyMunicipality,
): NotificationAdministrationRepository => {
  const withRepository = <Result>(
    operation: (
      repository: NotificationAdministrationRepository,
    ) => Promise<Result>,
  ): Promise<Result> =>
    runtime.withTenantDatabase(municipality, (database) =>
      operation(
        createDrizzleNotificationAdministrationRepository(database, {
          municipalityId: municipality.id,
          createAuditWriter: (transaction) =>
            createMunicipalityAuditWriter(transaction, municipality),
        }),
      ),
    )

  return {
    municipalityId: municipality.id,
    listRequests: (input) =>
      withRepository((repository) => repository.listRequests(input)),
    findRequest: (requestId) =>
      withRepository((repository) => repository.findRequest(requestId)),
    retryRequest: (requestId, mutation) =>
      withRepository((repository) =>
        repository.retryRequest(requestId, mutation),
      ),
    cancelRequest: (requestId, mutation) =>
      withRepository((repository) =>
        repository.cancelRequest(requestId, mutation),
      ),
    listSuppressions: (input) =>
      withRepository((repository) => repository.listSuppressions(input)),
    findSuppression: (suppressionId) =>
      withRepository((repository) => repository.findSuppression(suppressionId)),
    createSuppression: (input, mutation) =>
      withRepository((repository) =>
        repository.createSuppression(input, mutation),
      ),
    liftSuppression: (suppressionId, mutation) =>
      withRepository((repository) =>
        repository.liftSuppression(suppressionId, mutation),
      ),
  }
}

const createMunicipalityHeadReader = (
  runtime: MunicipalityDatabaseRuntime,
  municipality: ReadyMunicipality,
  imagorConfig?: ImagorConfig,
): MunicipalityHeadReader => ({
  getCurrent: (now) =>
    runtime.withTenantDatabase(municipality, (database) =>
      createDrizzleMunicipalityHeadReader(
        database,
        municipality.id,
        imagorConfig
          ? (_objectId, objectKey) =>
              createImagorUrl(imagorConfig, municipality.id, objectKey, {
                width: 720,
                height: 900,
                mode: 'crop',
                smart: true,
                format: 'webp',
                quality: 82,
              })
          : undefined,
      ).getCurrent(now),
    ),
})

const createCommunityStructureRepository = (
  runtime: MunicipalityDatabaseRuntime,
  municipality: ReadyMunicipality,
  storage?: ObjectStorage,
  imagorConfig?: ImagorConfig,
): CommunityStructureRepository => {
  const withRepository = <Result>(
    operation: (repository: CommunityStructureRepository) => Promise<Result>,
  ): Promise<Result> =>
    runtime.withTenantDatabase(municipality, (database) =>
      operation(
        createDrizzleCommunityStructureRepository(
          database,
          (transaction) =>
            createMunicipalityAuditWriter(transaction, municipality),
          {
            municipalityId: municipality.id,
            objectDownloadUrl: (_objectId, objectKey) =>
              storage
                ? storage.createDownloadUrl(municipality.id, objectKey, 900)
                : null,
            objectImageUrl: (_objectId, objectKey) =>
              imagorConfig
                ? createImagorUrl(imagorConfig, municipality.id, objectKey, {
                    width: 1_200,
                    height: 1_200,
                    mode: 'fit-in',
                    format: 'webp',
                    quality: 84,
                  })
                : null,
          },
        ),
      ),
    )
  return {
    listPublic: (search, now) =>
      withRepository((repository) => repository.listPublic(search, now)),
    findPublic: (slug, now) =>
      withRepository((repository) => repository.findPublic(slug, now)),
    listAdmin: (query) =>
      withRepository((repository) => repository.listAdmin(query)),
    findAdmin: (id, now) =>
      withRepository((repository) => repository.findAdmin(id, now)),
    listReferences: () =>
      withRepository((repository) => repository.listReferences()),
    listRelatedDocumentIds: (unitId) =>
      withRepository((repository) => repository.listRelatedDocumentIds(unitId)),
    create: (input, mutation) =>
      withRepository((repository) => repository.create(input, mutation)),
    update: (id, input, mutation) =>
      withRepository((repository) => repository.update(id, input, mutation)),
    listDictionaries: (kind) =>
      withRepository((repository) => repository.listDictionaries(kind)),
    createDictionary: (kind, input, mutation) =>
      withRepository((repository) =>
        repository.createDictionary(kind, input, mutation),
      ),
    updateDictionary: (kind, id, input, mutation) =>
      withRepository((repository) =>
        repository.updateDictionary(kind, id, input, mutation),
      ),
    removeDictionary: (kind, id, mutation) =>
      withRepository((repository) =>
        repository.removeDictionary(kind, id, mutation),
      ),
  }
}

const createCommunityStructureDocumentResolver = (
  documentsRepository: DocumentsRepository,
): CommunityStructureDocumentResolver => ({
  resolvePublicReferences: (ids) =>
    ids.length === 0
      ? Promise.resolve([])
      : documentsRepository.resolvePublicReferences(ids),
  resolveAdminReferences: (ids) =>
    ids.length === 0
      ? Promise.resolve([])
      : documentsRepository.resolveAdminReferences(ids),
})

const createEnterprisesRegistryDocumentResolver = (
  documentsRepository: DocumentsRepository,
): EnterprisesRegistryDocumentResolver => ({
  resolvePublicReferences: (ids) =>
    ids.length === 0
      ? Promise.resolve([])
      : documentsRepository.resolvePublicReferences(ids),
  resolveAdminReferences: (ids) =>
    ids.length === 0
      ? Promise.resolve([])
      : documentsRepository.resolveAdminReferences(ids),
})

const createStaticPagesRepository = (
  runtime: MunicipalityDatabaseRuntime,
  municipality: ReadyMunicipality,
): StaticPagesRepository => ({
  listPublic: (now) =>
    runtime.withTenantDatabase(municipality, (database) =>
      createDrizzleStaticPagesRepository(database, (transaction) =>
        createMunicipalityAuditWriter(transaction, municipality),
      ).listPublic(now),
    ),
  listMenu: (now) =>
    runtime.withTenantDatabase(municipality, (database) =>
      createDrizzleStaticPagesRepository(database, (transaction) =>
        createMunicipalityAuditWriter(transaction, municipality),
      ).listMenu(now),
    ),
  findPublic: (slug, now) =>
    runtime.withTenantDatabase(municipality, (database) =>
      createDrizzleStaticPagesRepository(database, (transaction) =>
        createMunicipalityAuditWriter(transaction, municipality),
      ).findPublic(slug, now),
    ),
  findPublicRedirect: (oldSlug, now) =>
    runtime.withTenantDatabase(municipality, (database) =>
      createDrizzleStaticPagesRepository(database, (transaction) =>
        createMunicipalityAuditWriter(transaction, municipality),
      ).findPublicRedirect(oldSlug, now),
    ),
  findPublicGroup: (slug, now) =>
    runtime.withTenantDatabase(municipality, (database) =>
      createDrizzleStaticPagesRepository(database, (transaction) =>
        createMunicipalityAuditWriter(transaction, municipality),
      ).findPublicGroup(slug, now),
    ),
  findPublicAttachmentForDownload: (input, now) =>
    runtime.withTenantDatabase(municipality, (database) =>
      createDrizzleStaticPagesRepository(database, (transaction) =>
        createMunicipalityAuditWriter(transaction, municipality),
      ).findPublicAttachmentForDownload(input, now),
    ),
  listAdmin: (query) =>
    runtime.withTenantDatabase(municipality, (database) =>
      createDrizzleStaticPagesRepository(database, (transaction) =>
        createMunicipalityAuditWriter(transaction, municipality),
      ).listAdmin(query),
    ),
  findAdmin: (id) =>
    runtime.withTenantDatabase(municipality, (database) =>
      createDrizzleStaticPagesRepository(database, (transaction) =>
        createMunicipalityAuditWriter(transaction, municipality),
      ).findAdmin(id),
    ),
  listGroups: () =>
    runtime.withTenantDatabase(municipality, (database) =>
      createDrizzleStaticPagesRepository(database, (transaction) =>
        createMunicipalityAuditWriter(transaction, municipality),
      ).listGroups(),
    ),
  create: (page, mutation) =>
    runtime.withTenantDatabase(municipality, (database) =>
      createDrizzleStaticPagesRepository(database, (transaction) =>
        createMunicipalityAuditWriter(transaction, municipality),
      ).create(page, mutation),
    ),
  update: (id, page, mutation) =>
    runtime.withTenantDatabase(municipality, (database) =>
      createDrizzleStaticPagesRepository(database, (transaction) =>
        createMunicipalityAuditWriter(transaction, municipality),
      ).update(id, page, mutation),
    ),
  setPublication: (publication, mutation) =>
    runtime.withTenantDatabase(municipality, (database) =>
      createDrizzleStaticPagesRepository(database, (transaction) =>
        createMunicipalityAuditWriter(transaction, municipality),
      ).setPublication(publication, mutation),
    ),
  archive: (id, mutation) =>
    runtime.withTenantDatabase(municipality, (database) =>
      createDrizzleStaticPagesRepository(database, (transaction) =>
        createMunicipalityAuditWriter(transaction, municipality),
      ).archive(id, mutation),
    ),
  remove: (id, mutation) =>
    runtime.withTenantDatabase(municipality, (database) =>
      createDrizzleStaticPagesRepository(database, (transaction) =>
        createMunicipalityAuditWriter(transaction, municipality),
      ).remove(id, mutation),
    ),
  createGroup: (group, mutation) =>
    runtime.withTenantDatabase(municipality, (database) =>
      createDrizzleStaticPagesRepository(database, (transaction) =>
        createMunicipalityAuditWriter(transaction, municipality),
      ).createGroup(group, mutation),
    ),
  updateGroup: (id, group, mutation) =>
    runtime.withTenantDatabase(municipality, (database) =>
      createDrizzleStaticPagesRepository(database, (transaction) =>
        createMunicipalityAuditWriter(transaction, municipality),
      ).updateGroup(id, group, mutation),
    ),
  reorderGroups: (orderedIds, mutation) =>
    runtime.withTenantDatabase(municipality, (database) =>
      createDrizzleStaticPagesRepository(database, (transaction) =>
        createMunicipalityAuditWriter(transaction, municipality),
      ).reorderGroups(orderedIds, mutation),
    ),
  removeGroup: (id, mutation) =>
    runtime.withTenantDatabase(municipality, (database) =>
      createDrizzleStaticPagesRepository(database, (transaction) =>
        createMunicipalityAuditWriter(transaction, municipality),
      ).removeGroup(id, mutation),
    ),
})

const createEnterprisesRegistryRepository = (
  runtime: MunicipalityDatabaseRuntime,
  municipality: ReadyMunicipality,
  storage?: ObjectStorage,
  imagorConfig?: ImagorConfig,
): EnterprisesRegistryRepository => {
  const withRepository = <Result>(
    operation: (repository: EnterprisesRegistryRepository) => Promise<Result>,
  ): Promise<Result> =>
    runtime.withTenantDatabase(municipality, (database) =>
      operation(
        createDrizzleEnterprisesRegistryRepository(
          database,
          (transaction) =>
            createMunicipalityAuditWriter(transaction, municipality),
          {
            municipalityId: municipality.id,
            objectDownloadUrl: (_objectId, objectKey) =>
              storage
                ? storage.createDownloadUrl(municipality.id, objectKey, 900)
                : null,
            objectImageUrl: (_objectId, objectKey) =>
              imagorConfig
                ? createImagorUrl(imagorConfig, municipality.id, objectKey, {
                    width: 1_600,
                    height: 1_200,
                    mode: 'fit-in',
                    format: 'webp',
                    quality: 85,
                  })
                : null,
          },
        ),
      ),
    )

  return {
    listPublic: (query) =>
      withRepository((repository) => repository.listPublic(query)),
    findPublic: (slug) =>
      withRepository((repository) => repository.findPublic(slug)),
    publicFacets: () =>
      withRepository((repository) => repository.publicFacets()),
    resolveReferences: (ids) =>
      withRepository((repository) => repository.resolveReferences(ids)),
    listAdmin: (query) =>
      withRepository((repository) => repository.listAdmin(query)),
    findAdmin: (id) => withRepository((repository) => repository.findAdmin(id)),
    statistics: () => withRepository((repository) => repository.statistics()),
    create: async (status, input, mutation) => {
      const territorialUnitBelongsToMunicipality =
        await runtime.territorialUnitBelongsToMunicipality(
          municipality.id,
          input.address.territorialUnitId,
        )
      if (!territorialUnitBelongsToMunicipality) {
        return { kind: 'territorial-unit-not-found' }
      }

      return withRepository((repository) =>
        repository.create(status, input, mutation),
      )
    },
    update: async (id, input, mutation) => {
      const territorialUnitBelongsToMunicipality =
        await runtime.territorialUnitBelongsToMunicipality(
          municipality.id,
          input.address.territorialUnitId,
        )
      if (!territorialUnitBelongsToMunicipality) {
        return { kind: 'territorial-unit-not-found' }
      }

      return withRepository((repository) =>
        repository.update(id, input, mutation),
      )
    },
    setStatus: (id, status, mutation) =>
      withRepository((repository) =>
        repository.setStatus(id, status, mutation),
      ),
    archive: (id, mutation) =>
      withRepository((repository) => repository.archive(id, mutation)),
    listSectors: () => withRepository((repository) => repository.listSectors()),
    createSector: (input, mutation) =>
      withRepository((repository) => repository.createSector(input, mutation)),
    updateSector: (id, input, mutation) =>
      withRepository((repository) =>
        repository.updateSector(id, input, mutation),
      ),
    setSectorState: (id, isActive, mutation) =>
      withRepository((repository) =>
        repository.setSectorState(id, isActive, mutation),
      ),
    reorderSectors: (orderedIds, mutation) =>
      withRepository((repository) =>
        repository.reorderSectors(orderedIds, mutation),
      ),
    listOwnershipTypes: () =>
      withRepository((repository) => repository.listOwnershipTypes()),
    createOwnershipType: (input, mutation) =>
      withRepository((repository) =>
        repository.createOwnershipType(input, mutation),
      ),
    updateOwnershipType: (id, input, mutation) =>
      withRepository((repository) =>
        repository.updateOwnershipType(id, input, mutation),
      ),
    setOwnershipTypeState: (id, isActive, mutation) =>
      withRepository((repository) =>
        repository.setOwnershipTypeState(id, isActive, mutation),
      ),
    reorderOwnershipTypes: (orderedIds, mutation) =>
      withRepository((repository) =>
        repository.reorderOwnershipTypes(orderedIds, mutation),
      ),
  }
}

const createBroadcastsRepository = (
  runtime: MunicipalityDatabaseRuntime,
  municipality: ReadyMunicipality,
  imagorConfig?: ImagorConfig,
): BroadcastsRepository => {
  const withRepository = <Result>(
    operation: (repository: BroadcastsRepository) => Promise<Result>,
  ): Promise<Result> =>
    runtime.withTenantDatabase(municipality, (database) =>
      operation(
        createDrizzleBroadcastsRepository(
          database,
          (transaction) =>
            createMunicipalityAuditWriter(transaction, municipality),
          {
            municipalityId: municipality.id,
            objectImageUrl: (_objectId, objectKey) =>
              imagorConfig
                ? createImagorUrl(imagorConfig, municipality.id, objectKey, {
                    width: 1_600,
                    height: 900,
                    mode: 'fit-in',
                    format: 'webp',
                    quality: 85,
                  })
                : null,
          },
        ),
      ),
    )

  return {
    listPublic: (query) =>
      withRepository((repository) => repository.listPublic(query)),
    findPublic: (id) =>
      withRepository((repository) => repository.findPublic(id)),
    listPublicFacets: (kind) =>
      withRepository((repository) => repository.listPublicFacets(kind)),
    findAbout: (kind) =>
      withRepository((repository) => repository.findAbout(kind)),
    listAdmin: (query) =>
      withRepository((repository) => repository.listAdmin(query)),
    findAdmin: (id) => withRepository((repository) => repository.findAdmin(id)),
    listAdminReferences: () =>
      withRepository((repository) => repository.listAdminReferences()),
    create: (input, mutation) =>
      withRepository((repository) => repository.create(input, mutation)),
    update: (id, input, mutation) =>
      withRepository((repository) => repository.update(id, input, mutation)),
    publish: (id, mutation) =>
      withRepository((repository) => repository.publish(id, mutation)),
    unpublish: (id, mutation) =>
      withRepository((repository) => repository.unpublish(id, mutation)),
    archive: (id, mutation) =>
      withRepository((repository) => repository.archive(id, mutation)),
    restore: (id, mutation) =>
      withRepository((repository) => repository.restore(id, mutation)),
    remove: (id, mutation) =>
      withRepository((repository) => repository.remove(id, mutation)),
    updateAbout: (input, mutation) =>
      withRepository((repository) => repository.updateAbout(input, mutation)),
  }
}

const createCalendarRepository = (
  runtime: MunicipalityDatabaseRuntime,
  municipality: ReadyMunicipality,
  storage?: ObjectStorage,
  imagorConfig?: ImagorConfig,
): CalendarRepository => {
  const withRepository = async <Result>(
    operation: (repository: CalendarRepository) => Promise<Result>,
  ): Promise<Result> => {
    const territorialUnits = await runtime.listMunicipalityTerritorialUnits(
      municipality.id,
    )

    return runtime.withTenantDatabase(municipality, (database) =>
      operation(
        createDrizzleCalendarRepository(database, {
          municipalityId: municipality.id,
          territorialUnits: territorialUnits.map(({ id, label }) => ({
            id,
            label,
          })),
          objectDownloadUrl: (_objectId, objectKey) =>
            storage
              ? storage.createDownloadUrl(municipality.id, objectKey, 900)
              : null,
          objectImageUrl: (_objectId, objectKey) =>
            imagorConfig
              ? createImagorUrl(imagorConfig, municipality.id, objectKey, {
                  width: 1_600,
                  height: 0,
                  mode: 'fit-in',
                  format: 'webp',
                  quality: 85,
                })
              : null,
          createAuditWriter: (transaction) =>
            createMunicipalityAuditWriter(transaction, municipality),
        }),
      ),
    )
  }

  return {
    listPublic: (query) =>
      withRepository((repository) => repository.listPublic(query)),
    findPublic: (slug, now) =>
      withRepository((repository) => repository.findPublic(slug, now)),
    publicFacets: (range) =>
      withRepository((repository) => repository.publicFacets(range)),
    upcoming: (limit, now) =>
      withRepository((repository) => repository.upcoming(limit, now)),
    listAdmin: (query) =>
      withRepository((repository) => repository.listAdmin(query)),
    findAdmin: (id) => withRepository((repository) => repository.findAdmin(id)),
    adminReferences: () =>
      withRepository((repository) => repository.adminReferences()),
    create: (input, mutation) =>
      withRepository((repository) => repository.create(input, mutation)),
    update: (id, input, mutation) =>
      withRepository((repository) => repository.update(id, input, mutation)),
    publish: (id, mutation) =>
      withRepository((repository) => repository.publish(id, mutation)),
    unpublish: (id, mutation) =>
      withRepository((repository) => repository.unpublish(id, mutation)),
    archive: (id, mutation) =>
      withRepository((repository) => repository.archive(id, mutation)),
    restore: (id, mutation) =>
      withRepository((repository) => repository.restore(id, mutation)),
    remove: (id, mutation) =>
      withRepository((repository) => repository.remove(id, mutation)),
    listDictionaries: (kind) =>
      withRepository((repository) => repository.listDictionaries(kind)),
    createDictionary: (kind, input, mutation) =>
      withRepository((repository) =>
        repository.createDictionary(kind, input, mutation),
      ),
    updateDictionary: (kind, id, input, mutation) =>
      withRepository((repository) =>
        repository.updateDictionary(kind, id, input, mutation),
      ),
    setDictionaryActive: (kind, id, isActive, mutation) =>
      withRepository((repository) =>
        repository.setDictionaryActive(kind, id, isActive, mutation),
      ),
    removeDictionary: (kind, id, mutation) =>
      withRepository((repository) =>
        repository.removeDictionary(kind, id, mutation),
      ),
  }
}

const createEconomicProfileRepository = (
  runtime: MunicipalityDatabaseRuntime,
  municipality: ReadyMunicipality,
  storage?: ObjectStorage,
  imagorConfig?: ImagorConfig,
): EconomicProfileRepository => {
  const withRepository = async <Result>(
    operation: (repository: EconomicProfileRepository) => Promise<Result>,
  ): Promise<Result> => {
    const territorialUnits = await runtime.listMunicipalityTerritorialUnits(
      municipality.id,
    )

    return runtime.withTenantDatabase(municipality, (database) =>
      operation(
        createDrizzleEconomicProfileRepository(database, {
          municipalityId: municipality.id,
          territorialUnitIds: territorialUnits.map((unit) => unit.id),
          objectDownloadUrl: (_objectId, objectKey) =>
            storage
              ? storage.createDownloadUrl(municipality.id, objectKey, 900)
              : null,
          objectImageUrl: (_objectId, objectKey) =>
            imagorConfig
              ? createImagorUrl(imagorConfig, municipality.id, objectKey, {
                  width: 1_600,
                  height: 0,
                  mode: 'fit-in',
                  format: 'webp',
                  quality: 85,
                })
              : null,
          createAuditWriter: (transaction) =>
            createMunicipalityAuditWriter(transaction, municipality),
        }),
      ),
    )
  }

  return {
    getCategory: (category, core) =>
      withRepository((repository) => repository.getCategory(category, core)),
    listSections: () =>
      withRepository((repository) => repository.listSections()),
    findSection: (key) =>
      withRepository((repository) => repository.findSection(key)),
    saveSection: (input, mutation) =>
      withRepository((repository) => repository.saveSection(input, mutation)),
    setSectionVisibility: (input, mutation) =>
      withRepository((repository) =>
        repository.setSectionVisibility(input, mutation),
      ),
    attachAsset: (input, mutation) =>
      withRepository((repository) => repository.attachAsset(input, mutation)),
    removeAsset: (input, mutation) =>
      withRepository((repository) => repository.removeAsset(input, mutation)),
    reorderAssets: (input, mutation) =>
      withRepository((repository) => repository.reorderAssets(input, mutation)),
    updateAssetMetadata: (input, mutation) =>
      withRepository((repository) =>
        repository.updateAssetMetadata(input, mutation),
      ),
  }
}

const createDocumentsRepository = (
  runtime: MunicipalityDatabaseRuntime,
  municipality: ReadyMunicipality,
): DocumentsRepository => {
  const withRepository = <Result>(
    operation: (repository: DocumentsRepository) => Promise<Result>,
  ): Promise<Result> =>
    runtime.withTenantDatabase(municipality, (database) =>
      operation(
        createDrizzleDocumentsRepository(
          database,
          municipality.id,
          (transaction) =>
            createMunicipalityAuditWriter(transaction, municipality),
        ),
      ),
    )

  return {
    overview: () => withRepository((repository) => repository.overview()),
    listPublic: (query) =>
      withRepository((repository) => repository.listPublic(query)),
    findPublic: (id) =>
      withRepository((repository) => repository.findPublic(id)),
    publicFacets: () =>
      withRepository((repository) => repository.publicFacets()),
    listPublicArchives: () =>
      withRepository((repository) => repository.listPublicArchives()),
    findPublicArchive: (slug, page, pageSize, search) =>
      withRepository((repository) =>
        repository.findPublicArchive(slug, page, pageSize, search),
      ),
    findPublicFileForDownload: (input) =>
      withRepository((repository) =>
        repository.findPublicFileForDownload(input),
      ),
    resolvePublicReferences: (ids) =>
      withRepository((repository) => repository.resolvePublicReferences(ids)),
    resolveAdminReferences: (ids) =>
      withRepository((repository) => repository.resolveAdminReferences(ids)),
    searchAdminReferences: (search, limit) =>
      withRepository((repository) =>
        repository.searchAdminReferences(search, limit),
      ),
    adminReferences: () =>
      withRepository((repository) => repository.adminReferences()),
    listAdmin: (query) =>
      withRepository((repository) => repository.listAdmin(query)),
    findAdmin: (id) => withRepository((repository) => repository.findAdmin(id)),
    listAdminArchives: () =>
      withRepository((repository) => repository.listAdminArchives()),
    findAdminArchive: (slug, page, pageSize, search) =>
      withRepository((repository) =>
        repository.findAdminArchive(slug, page, pageSize, search),
      ),
    statistics: () => withRepository((repository) => repository.statistics()),
    createType: (input, mutation) =>
      withRepository((repository) => repository.createType(input, mutation)),
    updateType: (input, mutation) =>
      withRepository((repository) => repository.updateType(input, mutation)),
    setTypeActive: (id, isActive, mutation) =>
      withRepository((repository) =>
        repository.setTypeActive(id, isActive, mutation),
      ),
    reorderTypes: (ids, mutation) =>
      withRepository((repository) => repository.reorderTypes(ids, mutation)),
    createBusinessStatus: (input, mutation) =>
      withRepository((repository) =>
        repository.createBusinessStatus(input, mutation),
      ),
    updateBusinessStatus: (input, mutation) =>
      withRepository((repository) =>
        repository.updateBusinessStatus(input, mutation),
      ),
    setBusinessStatusActive: (id, isActive, mutation) =>
      withRepository((repository) =>
        repository.setBusinessStatusActive(id, isActive, mutation),
      ),
    createCategory: (input, mutation) =>
      withRepository((repository) =>
        repository.createCategory(input, mutation),
      ),
    updateCategory: (input, mutation) =>
      withRepository((repository) =>
        repository.updateCategory(input, mutation),
      ),
    setCategoryActive: (id, isActive, mutation) =>
      withRepository((repository) =>
        repository.setCategoryActive(id, isActive, mutation),
      ),
    reorderCategories: (ids, mutation) =>
      withRepository((repository) =>
        repository.reorderCategories(ids, mutation),
      ),
    createTag: (input, mutation) =>
      withRepository((repository) => repository.createTag(input, mutation)),
    updateTag: (input, mutation) =>
      withRepository((repository) => repository.updateTag(input, mutation)),
    setTagActive: (id, isActive, mutation) =>
      withRepository((repository) =>
        repository.setTagActive(id, isActive, mutation),
      ),
    createKeyword: (input, mutation) =>
      withRepository((repository) => repository.createKeyword(input, mutation)),
    updateKeyword: (input, mutation) =>
      withRepository((repository) => repository.updateKeyword(input, mutation)),
    createConvocation: (input, mutation) =>
      withRepository((repository) =>
        repository.createConvocation(input, mutation),
      ),
    updateConvocation: (input, mutation) =>
      withRepository((repository) =>
        repository.updateConvocation(input, mutation),
      ),
    reorderConvocations: (ids, mutation) =>
      withRepository((repository) =>
        repository.reorderConvocations(ids, mutation),
      ),
    createSession: (input, mutation) =>
      withRepository((repository) => repository.createSession(input, mutation)),
    updateSession: (input, mutation) =>
      withRepository((repository) => repository.updateSession(input, mutation)),
    reorderSessions: (ids, mutation) =>
      withRepository((repository) => repository.reorderSessions(ids, mutation)),
    createArchive: (input, mutation) =>
      withRepository((repository) => repository.createArchive(input, mutation)),
    updateArchive: (input, mutation) =>
      withRepository((repository) => repository.updateArchive(input, mutation)),
    publishArchive: (id, mutation) =>
      withRepository((repository) => repository.publishArchive(id, mutation)),
    unpublishArchive: (id, mutation) =>
      withRepository((repository) => repository.unpublishArchive(id, mutation)),
    archiveArchive: (id, mutation) =>
      withRepository((repository) => repository.archiveArchive(id, mutation)),
    restoreArchive: (id, mutation) =>
      withRepository((repository) => repository.restoreArchive(id, mutation)),
    startBulk: (input, mutation) =>
      withRepository((repository) => repository.startBulk(input, mutation)),
    bulkStatus: (id) =>
      withRepository((repository) => repository.bulkStatus(id)),
    processBulk: (id, occurredAt) =>
      withRepository((repository) => repository.processBulk(id, occurredAt)),
    create: (input, mutation) =>
      withRepository((repository) => repository.create(input, mutation)),
    update: (input, mutation) =>
      withRepository((repository) => repository.update(input, mutation)),
    publish: (id, mutation) =>
      withRepository((repository) => repository.publish(id, mutation)),
    unpublish: (id, mutation) =>
      withRepository((repository) => repository.unpublish(id, mutation)),
    archive: (id, mutation) =>
      withRepository((repository) => repository.archive(id, mutation)),
    restore: (id, mutation) =>
      withRepository((repository) => repository.restore(id, mutation)),
    remove: (id, mutation) =>
      withRepository((repository) => repository.remove(id, mutation)),
  }
}

const createLinksRepository = (
  runtime: MunicipalityDatabaseRuntime,
  municipality: ReadyMunicipality,
): LinksRepository => ({
  listPublic: () =>
    runtime.withTenantDatabase(municipality, (database) =>
      createDrizzleLinksRepository(database, (transaction) =>
        createMunicipalityAuditWriter(transaction, municipality),
      ).listPublic(),
    ),
  listAdmin: () =>
    runtime.withTenantDatabase(municipality, (database) =>
      createDrizzleLinksRepository(database, (transaction) =>
        createMunicipalityAuditWriter(transaction, municipality),
      ).listAdmin(),
    ),
  create: (input, mutation) =>
    runtime.withTenantDatabase(municipality, (database) =>
      createDrizzleLinksRepository(database, (transaction) =>
        createMunicipalityAuditWriter(transaction, municipality),
      ).create(input, mutation),
    ),
  update: (id, input, mutation) =>
    runtime.withTenantDatabase(municipality, (database) =>
      createDrizzleLinksRepository(database, (transaction) =>
        createMunicipalityAuditWriter(transaction, municipality),
      ).update(id, input, mutation),
    ),
  setActive: (id, isActive, mutation) =>
    runtime.withTenantDatabase(municipality, (database) =>
      createDrizzleLinksRepository(database, (transaction) =>
        createMunicipalityAuditWriter(transaction, municipality),
      ).setActive(id, isActive, mutation),
    ),
  remove: (id, mutation) =>
    runtime.withTenantDatabase(municipality, (database) =>
      createDrizzleLinksRepository(database, (transaction) =>
        createMunicipalityAuditWriter(transaction, municipality),
      ).remove(id, mutation),
    ),
})

const createLandingRepository = (
  runtime: MunicipalityDatabaseRuntime,
  municipality: ReadyMunicipality,
  imagorConfig?: ImagorConfig,
): LandingRepository => {
  const withRepository = <Result>(
    operation: (repository: LandingRepository) => Promise<Result>,
  ): Promise<Result> =>
    runtime.withTenantDatabase(municipality, (database) =>
      operation(
        createDrizzleLandingRepository(
          database,
          (transaction) =>
            createMunicipalityAuditWriter(transaction, municipality),
          {
            municipalityId: municipality.id,
            imageUrl: (objectId, objectKey) =>
              imagorConfig
                ? createImagorUrl(imagorConfig, municipality.id, objectKey, {
                    width: 1_600,
                    height: 0,
                    mode: 'fit-in',
                    format: 'webp',
                    quality: 85,
                  })
                : `https://media.invalid/${municipality.id}/${objectId}`,
          },
        ),
      ),
    )

  return {
    getPage: (enabledFeatureKeys) =>
      withRepository((repository) => repository.getPage(enabledFeatureKeys)),
    getEditor: () => withRepository((repository) => repository.getEditor()),
    updateAppearance: (input, mutation) =>
      withRepository((repository) =>
        repository.updateAppearance(input, mutation),
      ),
    replaceGallery: (items, mutation) =>
      withRepository((repository) =>
        repository.replaceGallery(items, mutation),
      ),
    createInformer: (input, mutation) =>
      withRepository((repository) =>
        repository.createInformer(input, mutation),
      ),
    updateInformer: (input, mutation) =>
      withRepository((repository) =>
        repository.updateInformer(input, mutation),
      ),
    removeInformer: (id, mutation) =>
      withRepository((repository) => repository.removeInformer(id, mutation)),
    reorderInformers: (orderedIds, mutation) =>
      withRepository((repository) =>
        repository.reorderInformers(orderedIds, mutation),
      ),
    replaceShortcuts: (featureKeys, mutation) =>
      withRepository((repository) =>
        repository.replaceShortcuts(featureKeys, mutation),
      ),
    replaceSections: (contributionKeys, mutation) =>
      withRepository((repository) =>
        repository.replaceSections(contributionKeys, mutation),
      ),
    createPartner: (input, mutation) =>
      withRepository((repository) => repository.createPartner(input, mutation)),
    updatePartner: (input, mutation) =>
      withRepository((repository) => repository.updatePartner(input, mutation)),
    setPartnerActive: (id, isActive, mutation) =>
      withRepository((repository) =>
        repository.setPartnerActive(id, isActive, mutation),
      ),
    removePartner: (id, mutation) =>
      withRepository((repository) => repository.removePartner(id, mutation)),
    reorderPartners: (orderedIds, mutation) =>
      withRepository((repository) =>
        repository.reorderPartners(orderedIds, mutation),
      ),
    createUsefulLink: (input, mutation) =>
      withRepository((repository) =>
        repository.createUsefulLink(input, mutation),
      ),
    updateUsefulLink: (input, mutation) =>
      withRepository((repository) =>
        repository.updateUsefulLink(input, mutation),
      ),
    setUsefulLinkActive: (id, isActive, mutation) =>
      withRepository((repository) =>
        repository.setUsefulLinkActive(id, isActive, mutation),
      ),
    removeUsefulLink: (id, mutation) =>
      withRepository((repository) => repository.removeUsefulLink(id, mutation)),
    reorderUsefulLinks: (orderedIds, mutation) =>
      withRepository((repository) =>
        repository.reorderUsefulLinks(orderedIds, mutation),
      ),
  }
}

const dateInTimeZone = (date: Date, timeZone: string): string => {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const values = new Map(parts.map((part) => [part.type, part.value]))
  const year = values.get('year')
  const month = values.get('month')
  const day = values.get('day')
  if (!year || !month || !day) {
    throw new Error(`Could not resolve the current date in ${timeZone}`)
  }
  return `${year}-${month}-${day}`
}

const createLandingCurrentHeadProvider = (
  runtime: MunicipalityDatabaseRuntime,
  municipality: ReadyMunicipality,
  now: Date,
): LandingCurrentHeadProvider => ({
  getCurrentHead: () =>
    runtime.withTenantDatabase(municipality, async (database) => {
      const currentDate = dateInTimeZone(now, municipality.timezone)
      const [head] = await database
        .select({
          id: communityStructureUnits.id,
          slug: communityStructureUnits.slug,
          familyName: communityStructureUnits.familyName,
          givenName: communityStructureUnits.givenName,
          patronymic: communityStructureUnits.patronymic,
          position: communityStructureUnits.position,
          termTitle: communityStructureElectedTerms.title,
        })
        .from(communityStructureUnits)
        .innerJoin(
          communityStructureElectedTerms,
          eq(
            communityStructureElectedTerms.personId,
            communityStructureUnits.id,
          ),
        )
        .where(
          and(
            eq(communityStructureUnits.kind, 'person'),
            eq(communityStructureUnits.status, 'active'),
            eq(communityStructureUnits.officeStatus, 'current'),
            eq(communityStructureElectedTerms.role, 'community-head'),
            or(
              isNull(communityStructureElectedTerms.startsOn),
              lte(communityStructureElectedTerms.startsOn, currentDate),
            ),
            or(
              isNull(communityStructureElectedTerms.endsOn),
              gte(communityStructureElectedTerms.endsOn, currentDate),
            ),
          ),
        )
        .orderBy(
          asc(communityStructureUnits.sortOrder),
          asc(communityStructureElectedTerms.startsOn),
          asc(communityStructureUnits.id),
        )
        .limit(1)

      if (!head) {
        return null
      }
      const name = [head.familyName, head.givenName, head.patronymic]
        .filter((part): part is string => part !== null)
        .join(' ')
      return {
        id: head.id,
        name,
        position: head.position ?? head.termTitle,
        profilePath: communityStructurePublicUnitPath(head.slug),
        photoUrl: null,
      }
    }),
})

const createEconomicProfileCoreProjection = async (
  runtime: MunicipalityDatabaseRuntime,
  municipality: ReadyMunicipality,
  profileRepository: MunicipalityProfileRepository,
  currentHead: LandingCurrentHeadProvider,
): Promise<EconomicProfileCoreProjection> => {
  const [profile, territorialUnits, head] = await Promise.all([
    profileRepository.get(),
    runtime.listMunicipalityTerritorialUnits(municipality.id),
    currentHead.getCurrentHead(),
  ])
  const knownAreas = territorialUnits.flatMap((unit) =>
    unit.areaSquareKilometres === null
      ? []
      : [Number(unit.areaSquareKilometres)],
  )
  const knownPopulations = territorialUnits.flatMap((unit) =>
    unit.population === null ? [] : [unit.population],
  )
  const administrativeCentre =
    territorialUnits.find((unit) => unit.isAdministrativeCentre)?.label ?? null

  return economicProfileCoreProjectionSchema.parse({
    municipality: {
      id: municipality.id,
      name: municipality.name,
      headName: head?.name ?? null,
      hotline: profile?.phone ?? null,
      email: profile?.email ?? null,
      postalAddress: profile?.addressLine ?? null,
      administrativeCentre,
      regionName: municipality.regionName,
      edrpou: null,
      totalAreaSquareKilometres:
        knownAreas.length === 0
          ? null
          : String(knownAreas.reduce((total, area) => total + area, 0)),
      latestPopulation:
        knownPopulations.length === 0
          ? null
          : knownPopulations.reduce(
              (total, population) => total + population,
              0,
            ),
    },
    territorialUnits: territorialUnits.map((unit) => ({
      id: unit.id,
      name: unit.label,
      kind: unit.kind,
      areaSquareKilometres: unit.areaSquareKilometres,
      population: unit.population,
      headName: null,
      address: null,
      phone: null,
      email: null,
    })),
  })
}

const createNewsRepository = (
  runtime: MunicipalityDatabaseRuntime,
  municipality: ReadyMunicipality,
  imagorConfig?: ImagorConfig,
): NewsRepository => {
  const withRepository = <Result>(
    operation: (repository: NewsRepository) => Promise<Result>,
  ): Promise<Result> =>
    runtime.withTenantDatabase(municipality, (database) =>
      operation(
        createDrizzleNewsRepository(
          database,
          (transaction) =>
            createMunicipalityAuditWriter(transaction, municipality),
          {
            async hasReferences(transaction, tagId) {
              const calendar = await transaction
                .select({ id: calendarEvents.id })
                .from(calendarEvents)
                .where(eq(calendarEvents.newsTagId, tagId))
                .limit(1)
              if (calendar.length > 0) return true
              const services = await transaction
                .select({ id: serviceCatalogSections.id })
                .from(serviceCatalogSections)
                .where(eq(serviceCatalogSections.newsTagId, tagId))
                .limit(1)
              if (services.length > 0) return true
              const genderEquality = await transaction
                .select({ id: genderEqualitySettings.key })
                .from(genderEqualitySettings)
                .where(eq(genderEqualitySettings.newsTagId, tagId))
                .limit(1)
              return genderEquality.length > 0
            },
            async mergeReferences(transaction, sourceId, targetId, occurredAt) {
              await transaction
                .update(calendarEvents)
                .set({ newsTagId: targetId, updatedAt: occurredAt })
                .where(eq(calendarEvents.newsTagId, sourceId))
              await transaction
                .update(serviceCatalogSections)
                .set({ newsTagId: targetId, updatedAt: occurredAt })
                .where(eq(serviceCatalogSections.newsTagId, sourceId))
              await transaction
                .update(genderEqualitySettings)
                .set({
                  newsTagId: targetId,
                  revision: sql`${genderEqualitySettings.revision} + 1`,
                  updatedAt: occurredAt,
                })
                .where(eq(genderEqualitySettings.newsTagId, sourceId))
            },
          },
          {
            municipalityId: municipality.id,
            objectImageUrl: (_objectId, objectKey) =>
              imagorConfig
                ? createImagorUrl(imagorConfig, municipality.id, objectKey, {
                    width: 1_600,
                    height: 0,
                    mode: 'fit-in',
                    format: 'webp',
                    quality: 85,
                  })
                : null,
          },
        ),
      ),
    )

  return {
    listPublic: (query, now) =>
      withRepository((repository) => repository.listPublic(query, now)),
    findPublic: (slug, now) =>
      withRepository((repository) => repository.findPublic(slug, now)),
    listRelated: (input, now) =>
      withRepository((repository) => repository.listRelated(input, now)),
    listPublicReferences: (now) =>
      withRepository((repository) => repository.listPublicReferences(now)),
    listAdminReferences: () =>
      withRepository((repository) => repository.listAdminReferences()),
    listAdmin: (query) =>
      withRepository((repository) => repository.listAdmin(query)),
    findAdmin: (id) => withRepository((repository) => repository.findAdmin(id)),
    create: (input, mutation) =>
      withRepository((repository) => repository.create(input, mutation)),
    update: (id, input, mutation, canManageEditorialFlags) =>
      withRepository((repository) =>
        repository.update(id, input, mutation, canManageEditorialFlags),
      ),
    publish: (input, mutation) =>
      withRepository((repository) => repository.publish(input, mutation)),
    unpublish: (id, mutation) =>
      withRepository((repository) => repository.unpublish(id, mutation)),
    archive: (id, mutation) =>
      withRepository((repository) => repository.archive(id, mutation)),
    restore: (id, mutation) =>
      withRepository((repository) => repository.restore(id, mutation)),
    remove: (id, mutation) =>
      withRepository((repository) => repository.remove(id, mutation)),
    listCategories: () =>
      withRepository((repository) => repository.listCategories()),
    createCategory: (input, mutation) =>
      withRepository((repository) =>
        repository.createCategory(input, mutation),
      ),
    updateCategory: (id, input, mutation) =>
      withRepository((repository) =>
        repository.updateCategory(id, input, mutation),
      ),
    setCategoryActive: (id, isActive, mutation) =>
      withRepository((repository) =>
        repository.setCategoryActive(id, isActive, mutation),
      ),
    removeCategory: (id, mutation) =>
      withRepository((repository) => repository.removeCategory(id, mutation)),
    listTags: () => withRepository((repository) => repository.listTags()),
    createTag: (input, mutation) =>
      withRepository((repository) => repository.createTag(input, mutation)),
    updateTag: (id, input, mutation) =>
      withRepository((repository) => repository.updateTag(id, input, mutation)),
    mergeTag: (sourceId, targetId, mutation) =>
      withRepository((repository) =>
        repository.mergeTag(sourceId, targetId, mutation),
      ),
    removeTag: (id, mutation) =>
      withRepository((repository) => repository.removeTag(id, mutation)),
  }
}

const createPublicDiscussionsRepository = (
  runtime: MunicipalityDatabaseRuntime,
  municipality: ReadyMunicipality,
  imagorConfig?: ImagorConfig,
): PublicDiscussionsRepository => {
  const withRepository = <Result>(
    operation: (repository: PublicDiscussionsRepository) => Promise<Result>,
  ): Promise<Result> =>
    runtime.withTenantDatabase(municipality, (database) =>
      operation(
        createDrizzlePublicDiscussionsRepository(database, {
          municipalityId: municipality.id,
          objectImageUrl: (_objectId, objectKey) =>
            imagorConfig
              ? createImagorUrl(imagorConfig, municipality.id, objectKey, {
                  width: 1_600,
                  height: 0,
                  mode: 'fit-in',
                  format: 'webp',
                  quality: 85,
                })
              : null,
          createAuditWriter: (transaction) =>
            createMunicipalityAuditWriter(transaction, municipality),
        }),
      ),
    )

  return {
    overview: (now) => withRepository((repository) => repository.overview(now)),
    listPublicActs: (query, now) =>
      withRepository((repository) => repository.listPublicActs(query, now)),
    findPublicAct: (id, now, actorId) =>
      withRepository((repository) =>
        repository.findPublicAct(id, now, actorId),
      ),
    listPublicConsultations: (query, now) =>
      withRepository((repository) =>
        repository.listPublicConsultations(query, now),
      ),
    findPublicConsultation: (id, now) =>
      withRepository((repository) =>
        repository.findPublicConsultation(id, now),
      ),
    listComments: (query, now, actorId) =>
      withRepository((repository) =>
        repository.listComments(query, now, actorId),
      ),
    createComment: (input, mutation, now) =>
      withRepository((repository) =>
        repository.createComment(input, mutation, now),
      ),
    setReaction: (target, reaction, mutation, now) =>
      withRepository((repository) =>
        repository.setReaction(target, reaction, mutation, now),
      ),
    removeReaction: (target, mutation, now) =>
      withRepository((repository) =>
        repository.removeReaction(target, mutation, now),
      ),
    getSettings: () => withRepository((repository) => repository.getSettings()),
    updateSettings: (expectedRevision, input, mutation) =>
      withRepository((repository) =>
        repository.updateSettings(expectedRevision, input, mutation),
      ),
    adminReferences: () =>
      withRepository((repository) => repository.adminReferences()),
    listAdminActs: (query, now) =>
      withRepository((repository) => repository.listAdminActs(query, now)),
    findAdminAct: (id, now, actorId) =>
      withRepository((repository) => repository.findAdminAct(id, now, actorId)),
    createAct: (input, mutation, now) =>
      withRepository((repository) =>
        repository.createAct(input, mutation, now),
      ),
    updateAct: (id, expectedRevision, input, mutation, now) =>
      withRepository((repository) =>
        repository.updateAct(id, expectedRevision, input, mutation, now),
      ),
    scheduleAct: (id, expectedRevision, mutation, now) =>
      withRepository((repository) =>
        repository.scheduleAct(id, expectedRevision, mutation, now),
      ),
    closeAct: (id, expectedRevision, reason, mutation, now) =>
      withRepository((repository) =>
        repository.closeAct(id, expectedRevision, reason, mutation, now),
      ),
    changeActVisibility: (id, expectedRevision, visibility, mutation, now) =>
      withRepository((repository) =>
        repository.changeActVisibility(
          id,
          expectedRevision,
          visibility,
          mutation,
          now,
        ),
      ),
    archiveAct: (id, expectedRevision, mutation, now) =>
      withRepository((repository) =>
        repository.archiveAct(id, expectedRevision, mutation, now),
      ),
    listAdminConsultations: (query, now) =>
      withRepository((repository) =>
        repository.listAdminConsultations(query, now),
      ),
    listAdminComments: (query) =>
      withRepository((repository) => repository.listAdminComments(query)),
    findAdminConsultation: (id, now) =>
      withRepository((repository) => repository.findAdminConsultation(id, now)),
    createConsultation: (input, mutation, now) =>
      withRepository((repository) =>
        repository.createConsultation(input, mutation, now),
      ),
    updateConsultation: (id, expectedRevision, input, mutation, now) =>
      withRepository((repository) =>
        repository.updateConsultation(
          id,
          expectedRevision,
          input,
          mutation,
          now,
        ),
      ),
    archiveConsultation: (id, expectedRevision, mutation, now) =>
      withRepository((repository) =>
        repository.archiveConsultation(id, expectedRevision, mutation, now),
      ),
    moderateComment: (commentId, expectedUpdatedAt, moderation, mutation) =>
      withRepository((repository) =>
        repository.moderateComment(
          commentId,
          expectedUpdatedAt,
          moderation,
          mutation,
        ),
      ),
    listDictionaries: (kind, includeInactive) =>
      withRepository((repository) =>
        repository.listDictionaries(kind, includeInactive),
      ),
    createDictionary: (kind, input, mutation) =>
      withRepository((repository) =>
        repository.createDictionary(kind, input, mutation),
      ),
    updateDictionary: (kind, id, expectedRevision, input, mutation) =>
      withRepository((repository) =>
        repository.updateDictionary(
          kind,
          id,
          expectedRevision,
          input,
          mutation,
        ),
      ),
    changeDictionaryState: (kind, id, expectedRevision, isActive, mutation) =>
      withRepository((repository) =>
        repository.changeDictionaryState(
          kind,
          id,
          expectedRevision,
          isActive,
          mutation,
        ),
      ),
  }
}

const workflowDisplayName = (profile: WorkflowMemberProfile): string =>
  profile.displayName.slice(0, 300)

const petitionAddressFromProfile = (
  address: MemberProfile['registrationAddress'],
) => {
  if (!address) return null
  const { territorialUnitId: _territorialUnitId, ...petitionAddress } = address
  return petitionAddress
}

const jobAddressFromProfile = (
  address: MemberProfile['registrationAddress'],
) => {
  if (!address) return null
  const {
    provider: _provider,
    providerPlaceId: _providerPlaceId,
    territorialUnitId: _territorialUnitId,
    ...jobAddress
  } = address
  return jobAddress
}

const appealMemberProfile = (
  profile: WorkflowMemberProfile,
): AppealMemberProfile => ({
  profileId: profile.id,
  actor: {
    actorId: profile.actorId,
    displayName: workflowDisplayName(profile),
    email: profile.email,
    phone: profile.phone,
  },
  registrationAddress: profile.registrationAddress,
  livingAddress: profile.livingAddress,
  birthDate: profile.birthDate,
  socialStatus: profile.socialStatus,
  preferentialCategory: profile.preferentialCategory,
})

const petitionMemberProfile = (
  profile: WorkflowMemberProfile,
): PetitionMemberProfile => ({
  profileId: profile.id,
  actor: {
    actorId: profile.actorId,
    displayName: workflowDisplayName(profile),
    email: profile.email,
    phone: profile.phone,
  },
  registrationAddress: petitionAddressFromProfile(profile.registrationAddress),
  livingAddress: petitionAddressFromProfile(profile.livingAddress),
  birthDate: profile.birthDate,
})

const jobMemberProfile = (
  profile: WorkflowMemberProfile,
): JobMemberProfile => ({
  profileId: profile.id,
  actorId: profile.actorId,
  displayName: workflowDisplayName(profile),
  birthDate: profile.birthDate,
  email: profile.email,
  phone: profile.phone,
  registrationAddress: jobAddressFromProfile(profile.registrationAddress),
  livingAddress: jobAddressFromProfile(profile.livingAddress),
})

const createAppealsRepository = (
  runtime: MunicipalityDatabaseRuntime,
  municipality: ReadyMunicipality,
  actor: AuthenticatedActor | null,
  currentMemberProfile: WorkflowMemberProfile | null,
  memberProfileRepository: MemberProfileRepository,
  coreProjection: EconomicProfileCoreProjection,
  storage?: ObjectStorage,
): AppealsRepository => {
  const withRepository = <Result>(
    operation: (repository: AppealsRepository) => Promise<Result>,
    memberProfile: WorkflowMemberProfile | null = currentMemberProfile,
  ): Promise<Result> =>
    runtime.withTenantDatabase(municipality, (database) =>
      operation(
        createDrizzleAppealsRepository(database, {
          municipalityId: municipality.id,
          memberProfiles: memberProfile
            ? [appealMemberProfile(memberProfile)]
            : [],
          hotline:
            coreProjection.municipality.hotline ||
            coreProjection.municipality.email
              ? {
                  label: 'Контакти громади',
                  phone: coreProjection.municipality.hotline,
                  email: coreProjection.municipality.email,
                }
              : null,
          createAuditWriter: (transaction) => {
            const writer = createMunicipalityAuditWriter(
              transaction,
              municipality,
            )
            return {
              append: (event) =>
                writer.append({
                  actor: {
                    kind: 'authenticated',
                    id: event.actor.id,
                    municipalityId: event.actor.municipalityId,
                    subject: event.actor.subject,
                    organizationId: event.actor.organizationId,
                    displayName:
                      actor?.actorId === event.actor.id
                        ? actor.displayName
                        : null,
                  },
                  requestId: event.requestId,
                  featureKey: event.featureKey,
                  action: event.action,
                  target: event.target,
                  details: event.details,
                  occurredAt: event.occurredAt,
                }),
            }
          },
          objectDownloadUrl: (_objectId, objectKey, expiresAt) => {
            if (!storage) {
              throw new Error('Appeals object storage is unavailable.')
            }
            const expiresInSeconds = Math.max(
              1,
              Math.ceil((expiresAt.getTime() - Date.now()) / 1_000),
            )
            return storage.createDownloadUrl(
              municipality.id,
              objectKey,
              expiresInSeconds,
            )
          },
          ...(storage
            ? {
                privateExportWriter: createDrizzlePrivateExportWriter(
                  database,
                  {
                    municipalityId: municipality.id,
                    ownerFeature: 'appeals-export',
                    storage,
                  },
                ),
              }
            : {}),
        }),
      ),
    )

  return {
    overview: () => withRepository((repository) => repository.overview()),
    listPublic: (input) =>
      withRepository((repository) => repository.listPublic(input)),
    findPublic: (id) =>
      withRepository((repository) => repository.findPublic(id)),
    listMine: (actorId, input) =>
      withRepository((repository) => repository.listMine(actorId, input)),
    findMine: (actorId, id) =>
      withRepository((repository) => repository.findMine(actorId, id)),
    createMine: (authorActorId, input, mutation) =>
      withRepository((repository) =>
        repository.createMine(authorActorId, input, mutation),
      ),
    createForMember: async (memberProfileId, input, mutation) => {
      const memberProfile =
        await memberProfileRepository.findForWorkflow(memberProfileId)
      return withRepository(
        (repository) =>
          repository.createForMember(memberProfileId, input, mutation),
        memberProfile,
      )
    },
    adminReferences: () =>
      withRepository((repository) => repository.adminReferences()),
    listAdmin: (input) =>
      withRepository((repository) => repository.listAdmin(input)),
    findAdmin: (id) => withRepository((repository) => repository.findAdmin(id)),
    updateContent: (input, mutation) =>
      withRepository((repository) => repository.updateContent(input, mutation)),
    transition: (input, mutation) =>
      withRepository((repository) => repository.transition(input, mutation)),
    downloadPublic: (relationId, now) =>
      withRepository((repository) =>
        repository.downloadPublic(relationId, now),
      ),
    downloadMine: (actorId, relationId, now) =>
      withRepository((repository) =>
        repository.downloadMine(actorId, relationId, now),
      ),
    downloadAdmin: (relationId, now) =>
      withRepository((repository) => repository.downloadAdmin(relationId, now)),
    listDictionary: (kind, includeInactive) =>
      withRepository((repository) =>
        repository.listDictionary(kind, includeInactive),
      ),
    createDictionary: (kind, input, mutation) =>
      withRepository((repository) =>
        repository.createDictionary(kind, input, mutation),
      ),
    updateDictionary: (kind, input, mutation) =>
      withRepository((repository) =>
        repository.updateDictionary(kind, input, mutation),
      ),
    setDictionaryActive: (kind, id, expectedRevision, active, mutation) =>
      withRepository((repository) =>
        repository.setDictionaryActive(
          kind,
          id,
          expectedRevision,
          active,
          mutation,
        ),
      ),
    replaceWorkflow: (expectedRevision, transitions, mutation) =>
      withRepository((repository) =>
        repository.replaceWorkflow(expectedRevision, transitions, mutation),
      ),
    getSettings: () => withRepository((repository) => repository.getSettings()),
    updateSettings: (expectedRevision, data, mutation) =>
      withRepository((repository) =>
        repository.updateSettings(expectedRevision, data, mutation),
      ),
    statistics: (input) =>
      withRepository((repository) => repository.statistics(input)),
    exportRows: (input, mutation) =>
      withRepository((repository) => repository.exportRows(input, mutation)),
    listNotifications: (input) =>
      withRepository((repository) => repository.listNotifications(input)),
    retryNotification: (deliveryId, mutation) =>
      withRepository((repository) =>
        repository.retryNotification(deliveryId, mutation),
      ),
  }
}

const createPetitionsRepository = (
  runtime: MunicipalityDatabaseRuntime,
  municipality: ReadyMunicipality,
  actor: AuthenticatedActor | null,
  currentMemberProfile: WorkflowMemberProfile | null,
  memberProfileRepository: MemberProfileRepository,
  storage?: ObjectStorage,
): PetitionsRepository => {
  const withRepository = <Result>(
    operation: (repository: PetitionsRepository) => Promise<Result>,
    memberProfile: WorkflowMemberProfile | null = currentMemberProfile,
  ): Promise<Result> =>
    runtime.withTenantDatabase(municipality, (database) =>
      operation(
        createDrizzlePetitionsRepository(database, {
          municipalityId: municipality.id,
          memberProfiles: memberProfile
            ? [petitionMemberProfile(memberProfile)]
            : [],
          createAuditWriter: (transaction) => {
            const writer = createMunicipalityAuditWriter(
              transaction,
              municipality,
            )
            return {
              append: (event) =>
                writer.append({
                  actor: {
                    kind: 'authenticated',
                    id: event.actor.id,
                    municipalityId: event.actor.municipalityId,
                    subject: event.actor.subject,
                    organizationId: event.actor.organizationId,
                    displayName:
                      actor?.actorId === event.actor.id
                        ? actor.displayName
                        : null,
                  },
                  requestId: event.requestId,
                  featureKey: event.featureKey,
                  action: event.action,
                  target: event.target,
                  details: event.details,
                  occurredAt: new Date(event.occurredAt),
                }),
            }
          },
          objectDownloadUrl: (_objectId, objectKey, expiresAt) => {
            if (!storage) {
              throw new Error('Petitions object storage is unavailable.')
            }
            const expiresInSeconds = Math.max(
              1,
              Math.ceil((expiresAt.getTime() - Date.now()) / 1_000),
            )
            return storage.createDownloadUrl(
              municipality.id,
              objectKey,
              expiresInSeconds,
            )
          },
          ...(storage
            ? {
                privateExportWriter: createDrizzlePrivateExportWriter(
                  database,
                  {
                    municipalityId: municipality.id,
                    ownerFeature: 'petitions-export',
                    storage,
                  },
                ),
              }
            : {}),
        }),
      ),
    )

  return {
    municipalityId: municipality.id,
    listActiveCategories: () =>
      withRepository((repository) => repository.listActiveCategories()),
    overview: (now) => withRepository((repository) => repository.overview(now)),
    listPublic: (input, now) =>
      withRepository((repository) => repository.listPublic(input, now)),
    findPublic: (id, now) =>
      withRepository((repository) => repository.findPublic(id, now)),
    getPublicHelp: () =>
      withRepository((repository) => repository.getPublicHelp()),
    listMine: (actorId, input) =>
      withRepository((repository) => repository.listMine(actorId, input)),
    listSigned: (actorId, input) =>
      withRepository((repository) => repository.listSigned(actorId, input)),
    findMine: (actorId, id) =>
      withRepository((repository) => repository.findMine(actorId, id)),
    createMine: (input, mutation) =>
      withRepository((repository) => repository.createMine(input, mutation)),
    createForMember: async (memberProfileId, input, mutation) => {
      const memberProfile =
        await memberProfileRepository.findForWorkflow(memberProfileId)
      return withRepository(
        (repository) =>
          repository.createForMember(memberProfileId, input, mutation),
        memberProfile,
      )
    },
    signatureState: (petitionId, actorId, now) =>
      withRepository((repository) =>
        repository.signatureState(petitionId, actorId, now),
      ),
    sign: (petitionId, consentVersion, mutation) =>
      withRepository((repository) =>
        repository.sign(petitionId, consentVersion, mutation),
      ),
    adminReferences: () =>
      withRepository((repository) => repository.adminReferences()),
    listAdmin: (input) =>
      withRepository((repository) => repository.listAdmin(input)),
    findAdmin: (id) => withRepository((repository) => repository.findAdmin(id)),
    updateContent: (id, expectedRevision, input, mutation) =>
      withRepository((repository) =>
        repository.updateContent(id, expectedRevision, input, mutation),
      ),
    publish: (id, expectedRevision, mutation) =>
      withRepository((repository) =>
        repository.publish(id, expectedRevision, mutation),
      ),
    reject: (id, expectedRevision, reason, mutation) =>
      withRepository((repository) =>
        repository.reject(id, expectedRevision, reason, mutation),
      ),
    completeCollection: (id, expectedRevision, mutation) =>
      withRepository((repository) =>
        repository.completeCollection(id, expectedRevision, mutation),
      ),
    answer: (input, mutation) =>
      withRepository((repository) => repository.answer(input, mutation)),
    downloadPublic: (relationId, now) =>
      withRepository((repository) =>
        repository.downloadPublic(relationId, now),
      ),
    downloadMine: (actorId, relationId, now) =>
      withRepository((repository) =>
        repository.downloadMine(actorId, relationId, now),
      ),
    downloadAdmin: (relationId, now) =>
      withRepository((repository) => repository.downloadAdmin(relationId, now)),
    listCategories: (includeInactive) =>
      withRepository((repository) =>
        repository.listCategories(includeInactive),
      ),
    createCategory: (input, mutation) =>
      withRepository((repository) =>
        repository.createCategory(input, mutation),
      ),
    updateCategory: (input, mutation) =>
      withRepository((repository) =>
        repository.updateCategory(input, mutation),
      ),
    setCategoryActive: (id, expectedRevision, active, mutation) =>
      withRepository((repository) =>
        repository.setCategoryActive(id, expectedRevision, active, mutation),
      ),
    listReceptionPoints: (includeInactive) =>
      withRepository((repository) =>
        repository.listReceptionPoints(includeInactive),
      ),
    createReceptionPoint: (input, mutation) =>
      withRepository((repository) =>
        repository.createReceptionPoint(input, mutation),
      ),
    updateReceptionPoint: (input, mutation) =>
      withRepository((repository) =>
        repository.updateReceptionPoint(input, mutation),
      ),
    setReceptionPointActive: (id, expectedRevision, active, mutation) =>
      withRepository((repository) =>
        repository.setReceptionPointActive(
          id,
          expectedRevision,
          active,
          mutation,
        ),
      ),
    getSettings: () => withRepository((repository) => repository.getSettings()),
    updateSettings: (expectedRevision, input, mutation) =>
      withRepository((repository) =>
        repository.updateSettings(expectedRevision, input, mutation),
      ),
    getHelp: () => withRepository((repository) => repository.getHelp()),
    updateHelp: (expectedRevision, input, mutation) =>
      withRepository((repository) =>
        repository.updateHelp(expectedRevision, input, mutation),
      ),
    listSigners: (input) =>
      withRepository((repository) => repository.listSigners(input)),
    exportSigners: (petitionId, format, mutation) =>
      withRepository((repository) =>
        repository.exportSigners(petitionId, format, mutation),
      ),
    statistics: (input) =>
      withRepository((repository) => repository.statistics(input)),
    listNotifications: (input) =>
      withRepository((repository) => repository.listNotifications(input)),
    retryNotification: (deliveryId, mutation) =>
      withRepository((repository) =>
        repository.retryNotification(deliveryId, mutation),
      ),
  }
}

const createJobsRepository = (
  runtime: MunicipalityDatabaseRuntime,
  municipality: ReadyMunicipality,
  actor: AuthenticatedActor | null,
  currentMemberProfile: WorkflowMemberProfile | null,
  memberProfileRepository: MemberProfileRepository,
  storage?: ObjectStorage,
): JobsRepository => {
  const withRepository = async <Result>(
    operation: (repository: JobsRepository) => Promise<Result>,
    memberProfile: WorkflowMemberProfile | null = currentMemberProfile,
  ): Promise<Result> => {
    const territorialUnits = await runtime.listMunicipalityTerritorialUnits(
      municipality.id,
    )

    return runtime.withTenantDatabase(municipality, (database) =>
      operation(
        createDrizzleJobsRepository(database, {
          municipalityId: municipality.id,
          memberProfiles: memberProfile
            ? [jobMemberProfile(memberProfile)]
            : [],
          territorialUnits: territorialUnits.map(({ id, label }) => ({
            id,
            label,
          })),
          // Ready PDF objects are admitted only through the signature-checking
          // upload/import boundary. Jobs still validates ownership, MIME type,
          // size, and relation cardinality inside its transaction.
          isPdfSignatureVerified: () => true,
          createAuditWriter: (transaction) => {
            const writer = createMunicipalityAuditWriter(
              transaction,
              municipality,
            )
            return {
              append: (event) =>
                writer.append({
                  actor: {
                    kind: 'authenticated',
                    id: event.actor.id,
                    municipalityId: event.actor.municipalityId,
                    subject: event.actor.subject,
                    organizationId: event.actor.organizationId,
                    displayName:
                      actor?.actorId === event.actor.id
                        ? actor.displayName
                        : null,
                  },
                  requestId: event.requestId,
                  featureKey: event.featureKey,
                  action: event.action,
                  target: event.target,
                  details: event.details,
                  occurredAt: new Date(event.occurredAt),
                }),
            }
          },
          objectDownloadUrl: (_objectId, objectKey, expiresAt) => {
            if (!storage) {
              throw new Error('Jobs object storage is unavailable.')
            }
            const expiresInSeconds = Math.max(
              1,
              Math.ceil((expiresAt.getTime() - Date.now()) / 1_000),
            )
            return storage.createDownloadUrl(
              municipality.id,
              objectKey,
              expiresInSeconds,
            )
          },
        }),
      ),
    )
  }

  return {
    municipalityId: municipality.id,
    listPublicVacancies: (input, now) =>
      withRepository((repository) =>
        repository.listPublicVacancies(input, now),
      ),
    findPublicVacancy: (id, actorId, now) =>
      withRepository((repository) =>
        repository.findPublicVacancy(id, actorId, now),
      ),
    publicFacets: (now) =>
      withRepository((repository) => repository.publicFacets(now)),
    listMine: (actorId, input, now) =>
      withRepository((repository) => repository.listMine(actorId, input, now)),
    findMine: (actorId, id, now) =>
      withRepository((repository) => repository.findMine(actorId, id, now)),
    createMine: (input, mutation) =>
      withRepository((repository) => repository.createMine(input, mutation)),
    createForMember: async (
      memberProfileId,
      initialStatus,
      input,
      mutation,
    ) => {
      const memberProfile =
        await memberProfileRepository.findForWorkflow(memberProfileId)
      return withRepository(
        (repository) =>
          repository.createForMember(
            memberProfileId,
            initialStatus,
            input,
            mutation,
          ),
        memberProfile,
      )
    },
    downloadCompetitionResult: (relationId, now) =>
      withRepository((repository) =>
        repository.downloadCompetitionResult(relationId, now),
      ),
    downloadOwnResume: (actorId, relationId, now) =>
      withRepository((repository) =>
        repository.downloadOwnResume(actorId, relationId, now),
      ),
    adminReferences: () =>
      withRepository((repository) => repository.adminReferences()),
    getSettings: () => withRepository((repository) => repository.getSettings()),
    updateSettings: (expectedRevision, input, mutation) =>
      withRepository((repository) =>
        repository.updateSettings(expectedRevision, input, mutation),
      ),
    listAdminVacancies: (input, now) =>
      withRepository((repository) => repository.listAdminVacancies(input, now)),
    findAdminVacancy: (id, now) =>
      withRepository((repository) => repository.findAdminVacancy(id, now)),
    createVacancy: (input, mutation) =>
      withRepository((repository) => repository.createVacancy(input, mutation)),
    updateVacancy: (input, mutation) =>
      withRepository((repository) => repository.updateVacancy(input, mutation)),
    transitionVacancy: (id, expectedRevision, command, mutation) =>
      withRepository((repository) =>
        repository.transitionVacancy(id, expectedRevision, command, mutation),
      ),
    listAdminApplications: (input, now) =>
      withRepository((repository) =>
        repository.listAdminApplications(input, now),
      ),
    findAdminApplication: (id, now) =>
      withRepository((repository) => repository.findAdminApplication(id, now)),
    updateApplicationStatus: (id, expectedRevision, status, mutation) =>
      withRepository((repository) =>
        repository.updateApplicationStatus(
          id,
          expectedRevision,
          status,
          mutation,
        ),
      ),
    updateApplicationNotes: (
      id,
      expectedRevision,
      internalNotes,
      internalNotesHtml,
      mutation,
    ) =>
      withRepository((repository) =>
        repository.updateApplicationNotes(
          id,
          expectedRevision,
          internalNotes,
          internalNotesHtml,
          mutation,
        ),
      ),
    downloadApplicationResume: (relationId, now) =>
      withRepository((repository) =>
        repository.downloadApplicationResume(relationId, now),
      ),
    listCategories: (includeInactive) =>
      withRepository((repository) =>
        repository.listCategories(includeInactive),
      ),
    createCategory: (input, mutation) =>
      withRepository((repository) =>
        repository.createCategory(input, mutation),
      ),
    updateCategory: (input, mutation) =>
      withRepository((repository) =>
        repository.updateCategory(input, mutation),
      ),
    setCategoryActive: (id, expectedRevision, active, mutation) =>
      withRepository((repository) =>
        repository.setCategoryActive(id, expectedRevision, active, mutation),
      ),
    statistics: (now) =>
      withRepository((repository) => repository.statistics(now)),
    scheduleDueReminders: (now) =>
      withRepository((repository) => repository.scheduleDueReminders(now)),
  }
}

const createProzorroTendersRepository = (
  runtime: MunicipalityDatabaseRuntime,
  municipality: ReadyMunicipality,
): ProzorroTendersRepository => {
  const withRepository = <Result>(
    operation: (repository: ProzorroTendersRepository) => Promise<Result>,
  ): Promise<Result> =>
    runtime.withTenantDatabase(municipality, (database) =>
      operation(
        createDrizzleProzorroTendersRepository(database, {
          municipalityId: municipality.id,
          createAuditWriter: (transaction) => {
            const writer = createMunicipalityAuditWriter(
              transaction,
              municipality,
            )
            return {
              append: (event) =>
                writer.append({
                  actor: event.actor,
                  requestId: event.requestId,
                  featureKey: event.featureKey,
                  action: event.action,
                  target: event.target,
                  details: event.details,
                  occurredAt: event.occurredAt,
                }),
            }
          },
        }),
      ),
    )

  return {
    municipalityId: municipality.id,
    listPublic: (input) =>
      withRepository((repository) => repository.listPublic(input)),
    publicFacets: () =>
      withRepository((repository) => repository.publicFacets()),
    publicStatistics: (input) =>
      withRepository((repository) => repository.publicStatistics(input)),
    adminOverview: () =>
      withRepository((repository) => repository.adminOverview()),
    updateSettings: (expectedRevision, relatedDocumentsTagId, mutation) =>
      withRepository((repository) =>
        repository.updateSettings(
          expectedRevision,
          relatedDocumentsTagId,
          mutation,
        ),
      ),
    beginImport: (request) =>
      withRepository((repository) => repository.beginImport(request)),
    listCurrentSourceIds: () =>
      withRepository((repository) => repository.listCurrentSourceIds()),
    noteDiscovered: (runId, count) =>
      withRepository((repository) => repository.noteDiscovered(runId, count)),
    noteRejected: (runId, count, fetched) =>
      withRepository((repository) =>
        repository.noteRejected(runId, count, fetched),
      ),
    retireImportedTender: (sourceId, mutation) =>
      withRepository((repository) =>
        repository.retireImportedTender(sourceId, mutation),
      ),
    upsertImportedTender: (imported, mutation) =>
      withRepository((repository) =>
        repository.upsertImportedTender(imported, mutation),
      ),
    completeImport: (runId, activeOwners, finishedAt, mode) =>
      withRepository((repository) =>
        repository.completeImport(runId, activeOwners, finishedAt, mode),
      ),
    failImport: (runId, failureCode, finishedAt) =>
      withRepository((repository) =>
        repository.failImport(runId, failureCode, finishedAt),
      ),
  }
}

const createEDataSpendingRepository = (
  runtime: MunicipalityDatabaseRuntime,
  municipality: ReadyMunicipality,
): EDataSpendingRepository => {
  const withRepository = <Result>(
    operation: (repository: EDataSpendingRepository) => Promise<Result>,
  ): Promise<Result> =>
    runtime.withTenantDatabase(municipality, (database) =>
      operation(
        createDrizzleEDataSpendingRepository(database, {
          municipalityId: municipality.id,
          createAuditWriter: (transaction) => {
            const writer = createMunicipalityAuditWriter(
              transaction,
              municipality,
            )
            return {
              append: (event) =>
                writer.append({
                  actor: event.actor,
                  requestId: event.requestId,
                  featureKey: event.featureKey,
                  action: event.action,
                  target: event.target,
                  details: event.details,
                  occurredAt: event.occurredAt,
                }),
            }
          },
        }),
      ),
    )

  return {
    municipalityId: municipality.id,
    listTransactions: (input, policy) =>
      withRepository((repository) =>
        repository.listTransactions(input, policy),
      ),
    transactionFacets: () =>
      withRepository((repository) => repository.transactionFacets()),
    listContracts: (input, policy) =>
      withRepository((repository) => repository.listContracts(input, policy)),
    contractFacets: () =>
      withRepository((repository) => repository.contractFacets()),
    getAbout: () => withRepository((repository) => repository.getAbout()),
    adminOverview: (policy) =>
      withRepository((repository) => repository.adminOverview(policy)),
    updateAbout: (expectedRevision, document, html, mutation) =>
      withRepository((repository) =>
        repository.updateAbout(expectedRevision, document, html, mutation),
      ),
    findImportByIdempotencyKey: (idempotencyKey) =>
      withRepository((repository) =>
        repository.findImportByIdempotencyKey(idempotencyKey),
      ),
    beginImport: (request) =>
      withRepository((repository) => repository.beginImport(request)),
    getCheckpoint: (sourceKind, ownerEdrpou, adapterContractVersion) =>
      withRepository((repository) =>
        repository.getCheckpoint(
          sourceKind,
          ownerEdrpou,
          adapterContractVersion,
        ),
      ),
    commitImportPage: (page) =>
      withRepository((repository) => repository.commitImportPage(page)),
    completeImport: (runId, finishedAt) =>
      withRepository((repository) =>
        repository.completeImport(runId, finishedAt),
      ),
    failImport: (runId, failureCode, finishedAt) =>
      withRepository((repository) =>
        repository.failImport(runId, failureCode, finishedAt),
      ),
  }
}

const createOpenBudgetRepository = (
  runtime: MunicipalityDatabaseRuntime,
  municipality: ReadyMunicipality,
): OpenBudgetRepository => {
  const withRepository = <Result>(
    operation: (repository: OpenBudgetRepository) => Promise<Result>,
  ): Promise<Result> =>
    runtime.withTenantDatabase(municipality, (database) =>
      operation(
        createDrizzleOpenBudgetRepository(database, {
          municipalityId: municipality.id,
          createAuditWriter: (transaction) => {
            const writer = createMunicipalityAuditWriter(
              transaction,
              municipality,
            )
            return {
              append: (event) =>
                writer.append({
                  actor: event.actor,
                  requestId: event.requestId,
                  featureKey: event.featureKey,
                  action: event.action,
                  target: event.target,
                  details: event.details,
                  occurredAt: event.occurredAt,
                }),
            }
          },
        }),
      ),
    )

  return {
    municipalityId: municipality.id,
    publicPage: (input) =>
      withRepository((repository) => repository.publicPage(input)),
    findPublicAttachmentForDownload: (input) =>
      withRepository((repository) =>
        repository.findPublicAttachmentForDownload(input),
      ),
    adminOverview: () =>
      withRepository((repository) => repository.adminOverview()),
    updateSettings: (input, mutation) =>
      withRepository((repository) =>
        repository.updateSettings(input, mutation),
      ),
    replaceLocalPeriod: (input, mutation) =>
      withRepository((repository) =>
        repository.replaceLocalPeriod(input, mutation),
      ),
    deleteLocalPeriod: (input, mutation) =>
      withRepository((repository) =>
        repository.deleteLocalPeriod(input, mutation),
      ),
    upsertOfficialProjection: (projection) =>
      withRepository((repository) =>
        repository.upsertOfficialProjection(projection),
      ),
  }
}

const createGenderEqualityRepository = (
  runtime: MunicipalityDatabaseRuntime,
  municipality: ReadyMunicipality,
): GenderEqualityRepository => {
  const withRepository = <Result>(
    operation: (repository: GenderEqualityRepository) => Promise<Result>,
  ): Promise<Result> =>
    runtime.withTenantDatabase(municipality, (database) =>
      operation(
        createDrizzleGenderEqualityRepository(database, (transaction) => {
          const writer = createMunicipalityAuditWriter(
            transaction,
            municipality,
          )
          return {
            append: async (event) => {
              await writer.append({
                actor: event.actor,
                requestId: event.requestId,
                featureKey: event.featureKey,
                action: event.action,
                target: event.target,
                details: event.details,
                occurredAt: event.occurredAt,
              })
            },
          }
        }),
      ),
    )

  return {
    publicContent: (now) =>
      withRepository((repository) => repository.publicContent(now)),
    adminData: () => withRepository((repository) => repository.adminData()),
    updateSection: (input, mutation) =>
      withRepository((repository) => repository.updateSection(input, mutation)),
    updateSettings: (input, mutation) =>
      withRepository((repository) =>
        repository.updateSettings(input, mutation),
      ),
  }
}

const createBudgetSimulatorRepository = (
  runtime: MunicipalityDatabaseRuntime,
  municipality: ReadyMunicipality,
): BudgetSimulatorRepository => {
  const withRepository = <Result>(
    operation: (repository: BudgetSimulatorRepository) => Promise<Result>,
  ): Promise<Result> =>
    runtime.withTenantDatabase(municipality, (database) =>
      operation(
        createDrizzleBudgetSimulatorRepository(database, (transaction) =>
          createMunicipalityAuditWriter(transaction, municipality),
        ),
      ),
    )

  return {
    page: () => withRepository((repository) => repository.page()),
    updateSettings: (input, mutation) =>
      withRepository((repository) =>
        repository.updateSettings(input, mutation),
      ),
  }
}

const createParticipationBudgetRepository = (
  runtime: MunicipalityDatabaseRuntime,
  municipality: ReadyMunicipality,
): ParticipationBudgetRepository => {
  const withRepository = <Result>(
    operation: (repository: ParticipationBudgetRepository) => Promise<Result>,
  ): Promise<Result> =>
    runtime.withTenantDatabase(municipality, (database) =>
      operation(
        createDrizzleParticipationBudgetRepository(database, (transaction) =>
          createMunicipalityAuditWriter(transaction, municipality),
        ),
      ),
    )

  return {
    page: () => withRepository((repository) => repository.page()),
    updateSettings: (input, mutation) =>
      withRepository((repository) =>
        repository.updateSettings(input, mutation),
      ),
  }
}

const createSurveyRepository = (
  runtime: MunicipalityDatabaseRuntime,
  municipality: ReadyMunicipality,
  storage?: ObjectStorage,
): SurveyRepository => {
  const withRepository = <Result>(
    operation: (repository: SurveyRepository) => Promise<Result>,
  ): Promise<Result> =>
    runtime.withTenantDatabase(municipality, (database) =>
      operation(
        createDrizzleSurveyRepository(database, {
          municipalityId: municipality.id,
          createAuditWriter: (transaction) =>
            createMunicipalityAuditWriter(transaction, municipality),
          objectDownloadUrl: (_objectId, objectKey) => {
            if (!storage) {
              throw new Error('Survey object storage is unavailable.')
            }
            return storage.createDownloadUrl(municipality.id, objectKey, 900)
          },
        }),
      ),
    )

  return {
    getPublicAbout: () =>
      withRepository((repository) => repository.getPublicAbout()),
    overview: (now) => withRepository((repository) => repository.overview(now)),
    listPublic: (input, now) =>
      withRepository((repository) => repository.listPublic(input, now)),
    findPublic: (id, now) =>
      withRepository((repository) => repository.findPublic(id, now)),
    publicResults: (id, now) =>
      withRepository((repository) => repository.publicResults(id, now)),
    listPublicComments: (input, actorId, now) =>
      withRepository((repository) =>
        repository.listPublicComments(input, actorId, now),
      ),
    submissionState: (surveyId, actorId, now) =>
      withRepository((repository) =>
        repository.submissionState(surveyId, actorId, now),
      ),
    submit: (input, mutation, now) =>
      withRepository((repository) => repository.submit(input, mutation, now)),
    memberResults: (surveyId, actorId, now) =>
      withRepository((repository) =>
        repository.memberResults(surveyId, actorId, now),
      ),
    createComment: (input, mutation, now) =>
      withRepository((repository) =>
        repository.createComment(input, mutation, now),
      ),
    setReaction: (target, reaction, mutation, now) =>
      withRepository((repository) =>
        repository.setReaction(target, reaction, mutation, now),
      ),
    removeReaction: (target, mutation, now) =>
      withRepository((repository) =>
        repository.removeReaction(target, mutation, now),
      ),
    adminReferences: () =>
      withRepository((repository) => repository.adminReferences()),
    getAdminAbout: () =>
      withRepository((repository) => repository.getAdminAbout()),
    updateAbout: (expectedRevision, input, mutation) =>
      withRepository((repository) =>
        repository.updateAbout(expectedRevision, input, mutation),
      ),
    listAdmin: (input, now) =>
      withRepository((repository) => repository.listAdmin(input, now)),
    findAdmin: (id, now) =>
      withRepository((repository) => repository.findAdmin(id, now)),
    createSurvey: (input, mutation, now) =>
      withRepository((repository) =>
        repository.createSurvey(input, mutation, now),
      ),
    updateDraft: (id, expectedRevision, input, mutation, now) =>
      withRepository((repository) =>
        repository.updateDraft(id, expectedRevision, input, mutation, now),
      ),
    schedule: (id, expectedRevision, startsAt, endsAt, mutation, now) =>
      withRepository((repository) =>
        repository.schedule(
          id,
          expectedRevision,
          startsAt,
          endsAt,
          mutation,
          now,
        ),
      ),
    startNow: (id, expectedRevision, endsAt, mutation, now) =>
      withRepository((repository) =>
        repository.startNow(id, expectedRevision, endsAt, mutation, now),
      ),
    changeVisibility: (id, expectedRevision, visibility, mutation, now) =>
      withRepository((repository) =>
        repository.changeVisibility(
          id,
          expectedRevision,
          visibility,
          mutation,
          now,
        ),
      ),
    finishNow: (id, expectedRevision, reason, mutation, now) =>
      withRepository((repository) =>
        repository.finishNow(id, expectedRevision, reason, mutation, now),
      ),
    archive: (id, expectedRevision, reason, mutation, now) =>
      withRepository((repository) =>
        repository.archive(id, expectedRevision, reason, mutation, now),
      ),
    adminResults: (id, now) =>
      withRepository((repository) => repository.adminResults(id, now)),
    listAdminSubmissions: (input) =>
      withRepository((repository) => repository.listAdminSubmissions(input)),
    listAdminTextAnswers: (input) =>
      withRepository((repository) => repository.listAdminTextAnswers(input)),
    listAdminComments: (input, now) =>
      withRepository((repository) => repository.listAdminComments(input, now)),
    moderateComment: (commentId, expectedRevision, moderation, mutation) =>
      withRepository((repository) =>
        repository.moderateComment(
          commentId,
          expectedRevision,
          moderation,
          mutation,
        ),
      ),
    listAdminReactions: (input) =>
      withRepository((repository) => repository.listAdminReactions(input)),
    bindAttachment: (
      surveyId,
      objectId,
      title,
      position,
      expectedRevision,
      mutation,
      now,
    ) =>
      withRepository((repository) =>
        repository.bindAttachment(
          surveyId,
          objectId,
          title,
          position,
          expectedRevision,
          mutation,
          now,
        ),
      ),
    unbindAttachment: (
      surveyId,
      attachmentId,
      expectedRevision,
      mutation,
      now,
    ) =>
      withRepository((repository) =>
        repository.unbindAttachment(
          surveyId,
          attachmentId,
          expectedRevision,
          mutation,
          now,
        ),
      ),
    listCategories: (includeInactive) =>
      withRepository((repository) =>
        repository.listCategories(includeInactive),
      ),
    createCategory: (input, mutation) =>
      withRepository((repository) =>
        repository.createCategory(input, mutation),
      ),
    updateCategory: (id, expectedRevision, input, mutation) =>
      withRepository((repository) =>
        repository.updateCategory(id, expectedRevision, input, mutation),
      ),
    archiveCategory: (id, expectedRevision, mutation) =>
      withRepository((repository) =>
        repository.archiveCategory(id, expectedRevision, mutation),
      ),
  }
}

const createServicesRepository = (
  runtime: MunicipalityDatabaseRuntime,
  municipality: ReadyMunicipality,
  imagorConfig?: ImagorConfig,
): ServicesRepository => {
  const withRepository = <Result>(
    operation: (repository: ServicesRepository) => Promise<Result>,
  ): Promise<Result> =>
    runtime.withTenantDatabase(municipality, (database) =>
      operation(
        createDrizzleServicesRepository(
          database,
          (transaction) =>
            createMunicipalityAuditWriter(transaction, municipality),
          {
            municipalityId: municipality.id,
            ...(imagorConfig
              ? {
                  newsObjectImageUrl: (_objectId: string, objectKey: string) =>
                    createImagorUrl(imagorConfig, municipality.id, objectKey, {
                      width: 1_600,
                      height: 0,
                      mode: 'fit-in',
                      format: 'webp',
                      quality: 85,
                    }),
                }
              : {}),
          },
        ),
      ),
    )

  return {
    catalog: () => withRepository((repository) => repository.catalog()),
    findPublicSection: (slug) =>
      withRepository((repository) => repository.findPublicSection(slug)),
    findPublic: (sectionSlug, serviceSlug) =>
      withRepository((repository) =>
        repository.findPublic(sectionSlug, serviceSlug),
      ),
    findPublicTemplate: (relationId) =>
      withRepository((repository) => repository.findPublicTemplate(relationId)),
    getSettings: () => withRepository((repository) => repository.getSettings()),
    updateSettings: (input, mutation) =>
      withRepository((repository) =>
        repository.updateSettings(input, mutation),
      ),
    adminReferences: () =>
      withRepository((repository) => repository.adminReferences()),
    listSections: (query) =>
      withRepository((repository) => repository.listSections(query)),
    findSection: (id) =>
      withRepository((repository) => repository.findSection(id)),
    createSection: (input, mutation) =>
      withRepository((repository) => repository.createSection(input, mutation)),
    updateSection: (id, input, mutation) =>
      withRepository((repository) =>
        repository.updateSection(id, input, mutation),
      ),
    publishSection: (id, mutation) =>
      withRepository((repository) => repository.publishSection(id, mutation)),
    unpublishSection: (id, mutation) =>
      withRepository((repository) => repository.unpublishSection(id, mutation)),
    archiveSection: (id, mutation) =>
      withRepository((repository) => repository.archiveSection(id, mutation)),
    restoreSection: (id, mutation) =>
      withRepository((repository) => repository.restoreSection(id, mutation)),
    removeSection: (id, mutation) =>
      withRepository((repository) => repository.removeSection(id, mutation)),
    listItems: (query) =>
      withRepository((repository) => repository.listItems(query)),
    findItem: (id) => withRepository((repository) => repository.findItem(id)),
    createItem: (input, mutation) =>
      withRepository((repository) => repository.createItem(input, mutation)),
    updateItem: (id, input, mutation) =>
      withRepository((repository) =>
        repository.updateItem(id, input, mutation),
      ),
    publishItem: (id, mutation) =>
      withRepository((repository) => repository.publishItem(id, mutation)),
    unpublishItem: (id, mutation) =>
      withRepository((repository) => repository.unpublishItem(id, mutation)),
    archiveItem: (id, mutation) =>
      withRepository((repository) => repository.archiveItem(id, mutation)),
    restoreItem: (id, mutation) =>
      withRepository((repository) => repository.restoreItem(id, mutation)),
    removeItem: (id, mutation) =>
      withRepository((repository) => repository.removeItem(id, mutation)),
  }
}

const createInvestmentProjectsRepository = (
  runtime: MunicipalityDatabaseRuntime,
  municipality: ReadyMunicipality,
  storage?: ObjectStorage,
  imagorConfig?: ImagorConfig,
): InvestmentProjectsRepository => {
  const withRepository = async <Result>(
    operation: (repository: InvestmentProjectsRepository) => Promise<Result>,
  ): Promise<Result> => {
    const territorialUnits = await runtime.listMunicipalityTerritorialUnits(
      municipality.id,
    )
    return runtime.withTenantDatabase(municipality, (database) =>
      operation(
        createDrizzleInvestmentProjectsRepository(database, {
          municipalityId: municipality.id,
          territorialUnitIds: territorialUnits.map((item) => item.id),
          objectDownloadUrl: (_objectId, objectKey) =>
            storage
              ? storage.createDownloadUrl(municipality.id, objectKey, 900)
              : null,
          objectImageUrl: (_objectId, objectKey) =>
            imagorConfig
              ? createImagorUrl(imagorConfig, municipality.id, objectKey, {
                  width: 1_600,
                  height: 0,
                  mode: 'fit-in',
                  format: 'webp',
                  quality: 85,
                })
              : null,
          createAuditWriter: (transaction) =>
            createMunicipalityAuditWriter(transaction, municipality),
        }),
      ),
    )
  }

  return {
    listPublic: (query, today) =>
      withRepository((repository) => repository.listPublic(query, today)),
    findPublic: (slug, today) =>
      withRepository((repository) => repository.findPublic(slug, today)),
    facets: (query, today) =>
      withRepository((repository) => repository.facets(query, today)),
    listAdmin: (query, today) =>
      withRepository((repository) => repository.listAdmin(query, today)),
    findAdmin: (id, today) =>
      withRepository((repository) => repository.findAdmin(id, today)),
    createProject: (input, mutation, today) =>
      withRepository((repository) =>
        repository.createProject(input, mutation, today),
      ),
    updateProject: (id, expectedRevision, input, mutation, today) =>
      withRepository((repository) =>
        repository.updateProject(id, expectedRevision, input, mutation, today),
      ),
    publishProject: (id, expectedRevision, mutation, today) =>
      withRepository((repository) =>
        repository.publishProject(id, expectedRevision, mutation, today),
      ),
    unpublishProject: (id, expectedRevision, mutation, today) =>
      withRepository((repository) =>
        repository.unpublishProject(id, expectedRevision, mutation, today),
      ),
    archiveProject: (id, expectedRevision, mutation, today) =>
      withRepository((repository) =>
        repository.archiveProject(id, expectedRevision, mutation, today),
      ),
    restoreProject: (id, expectedRevision, mutation, today) =>
      withRepository((repository) =>
        repository.restoreProject(id, expectedRevision, mutation, today),
      ),
    listCategories: (includeInactive) =>
      withRepository((repository) =>
        repository.listCategories(includeInactive),
      ),
    createCategory: (input, mutation) =>
      withRepository((repository) =>
        repository.createCategory(input, mutation),
      ),
    updateCategory: (input, mutation) =>
      withRepository((repository) =>
        repository.updateCategory(input, mutation),
      ),
    deactivateCategory: (id, expectedRevision, mutation) =>
      withRepository((repository) =>
        repository.deactivateCategory(id, expectedRevision, mutation),
      ),
    reactivateCategory: (id, expectedRevision, mutation) =>
      withRepository((repository) =>
        repository.reactivateCategory(id, expectedRevision, mutation),
      ),
    listFundingSources: (includeInactive) =>
      withRepository((repository) =>
        repository.listFundingSources(includeInactive),
      ),
    createFundingSource: (input, mutation) =>
      withRepository((repository) =>
        repository.createFundingSource(input, mutation),
      ),
    updateFundingSource: (input, mutation) =>
      withRepository((repository) =>
        repository.updateFundingSource(input, mutation),
      ),
    deactivateFundingSource: (id, expectedRevision, mutation) =>
      withRepository((repository) =>
        repository.deactivateFundingSource(id, expectedRevision, mutation),
      ),
    reactivateFundingSource: (id, expectedRevision, mutation) =>
      withRepository((repository) =>
        repository.reactivateFundingSource(id, expectedRevision, mutation),
      ),
    searchTags: (query, limit) =>
      withRepository((repository) => repository.searchTags(query, limit)),
    createTag: (input, mutation) =>
      withRepository((repository) => repository.createTag(input, mutation)),
    updateTag: (input, mutation) =>
      withRepository((repository) => repository.updateTag(input, mutation)),
    statistics: (includeZeroCountActiveDictionaries, today) =>
      withRepository((repository) =>
        repository.statistics(includeZeroCountActiveDictionaries, today),
      ),
  }
}

const projectAuthenticatedActor = (
  runtime: MunicipalityDatabaseRuntime,
  municipality: ReadyMunicipality,
  actor: VerifiedRequestActor | null,
  observedAt: Date,
): Promise<AuthenticatedActor | null> => {
  if (!actor) {
    return Promise.resolve(null)
  }

  return runtime.withTenantDatabase(municipality, async (database) => {
    const repository = createTenantActorProjectionRepository(database, {
      municipalityId: municipality.id,
      organizationId: actor.organizationId,
    })
    const retained = await repository.findByLogtoSubject(actor.subject)
    const projection = await repository.project({
      subject: actor.subject,
      profile: retained?.profile ?? {
        displayName: null,
        email: null,
        phone: null,
      },
      observedAt,
    })

    return {
      actorId: projection.id,
      displayName: projection.profile.displayName,
      email: projection.profile.email,
      phone: projection.profile.phone,
      tokenKind: actor.tokenKind,
      authorizationKind: actor.authorizationKind,
      subject: actor.subject,
      organizationId: actor.organizationId,
      scopes: actor.scopes,
    }
  })
}

const createStoredObjectUploader = (
  runtime: MunicipalityDatabaseRuntime,
  municipality: ReadyMunicipality,
  storage: ObjectStorage,
): StoredObjectUploader => ({
  upload: (ownerFeature, file, occurredAt) =>
    runtime.withTenantDatabase(municipality, async (database) => {
      const uploaded = await createStoredObjectUploadService({
        municipalityId: municipality.id,
        ownerFeature,
        repository: createDrizzleStoredObjectRepository(
          database,
          municipality.id,
          ownerFeature,
        ),
        storage,
      }).upload(file, occurredAt)

      return {
        id: uploaded.id,
        ownerFeature,
        originalName: uploaded.originalName,
        mediaType: uploaded.mediaType as ReadyStoredObject['mediaType'],
        sizeBytes: uploaded.sizeBytes,
        sha256: uploaded.sha256,
        state: uploaded.state,
        createdAt: uploaded.createdAt.toISOString(),
        readyAt: uploaded.readyAt.toISOString(),
      }
    }),
})

const createMunicipalityFeedbackUploader = (
  runtime: MunicipalityDatabaseRuntime,
  municipality: ReadyMunicipality,
  storage: ObjectStorage,
): MunicipalityFeedbackUploader => {
  const uploader = createStoredObjectUploader(runtime, municipality, storage)
  return {
    upload: (file, occurredAt) =>
      uploader.upload('municipality-profile', file, occurredAt),
  }
}

const createMunicipalityFeedbackDownloadSigner = (
  municipality: ReadyMunicipality,
  storage: ObjectStorage,
): MunicipalityFeedbackDownloadSigner => ({
  async createDownloadUrl(attachment, expiresInSeconds) {
    if (!(await storage.exists(municipality.id, attachment.objectKey))) {
      throw new Error('The requested Municipality Profile object is missing.')
    }
    return storage.createDownloadUrl(
      municipality.id,
      attachment.objectKey,
      expiresInSeconds,
    )
  },
})

const createDocumentsDownloadSigner = (
  municipality: ReadyMunicipality,
  storage: ObjectStorage,
): DocumentsDownloadSigner => ({
  async createDownloadUrl(file, expiresInSeconds) {
    if (file.source !== 'document' && file.source !== 'archive') {
      throw new Error('Unsupported Documents file source.')
    }
    if (!(await storage.exists(municipality.id, file.objectKey))) {
      throw new Error('The requested Documents object is missing.')
    }
    return storage.createDownloadUrl(
      municipality.id,
      file.objectKey,
      expiresInSeconds,
    )
  },
})

const createServicesDownloadSigner = (
  municipality: ReadyMunicipality,
  storage: ObjectStorage,
): ServicesDownloadSigner => ({
  async createDownloadUrl(template, expiresInSeconds) {
    if (!(await storage.exists(municipality.id, template.objectKey))) {
      throw new Error('The requested Services template object is missing.')
    }
    return storage.createDownloadUrl(
      municipality.id,
      template.objectKey,
      expiresInSeconds,
    )
  },
})

const createOpenBudgetDownloadSigner = (
  municipality: ReadyMunicipality,
  storage: ObjectStorage,
): OpenBudgetDownloadSigner => ({
  async createDownloadUrl(attachment, expiresInSeconds) {
    if (!(await storage.exists(municipality.id, attachment.objectKey))) {
      throw new Error('The requested Open Budget object is missing.')
    }
    return storage.createDownloadUrl(
      municipality.id,
      attachment.objectKey,
      expiresInSeconds,
    )
  },
})

const createStaticPagesDownloadSigner = (
  municipality: ReadyMunicipality,
  storage: ObjectStorage,
  imagorConfig?: ImagorConfig,
): StaticPagesDownloadSigner => ({
  async createDownloadUrl(attachment, expiresInSeconds) {
    if (!(await storage.exists(municipality.id, attachment.objectKey))) {
      throw new Error('The requested Static Pages object is missing.')
    }
    return storage.createDownloadUrl(
      municipality.id,
      attachment.objectKey,
      expiresInSeconds,
    )
  },
  async createImageUrl(attachment, variant) {
    if (
      attachment.kind !== 'gallery' ||
      !attachment.mediaType.startsWith('image/')
    ) {
      throw new Error('Only Static Pages gallery images can be transformed.')
    }
    if (!imagorConfig) {
      throw new Error('Imagor is not configured.')
    }
    if (!(await storage.exists(municipality.id, attachment.objectKey))) {
      throw new Error('The requested Static Pages image is missing.')
    }
    return createImagorUrl(
      imagorConfig,
      municipality.id,
      attachment.objectKey,
      variant === 'grid'
        ? {
            width: 720,
            height: 540,
            mode: 'crop',
            smart: true,
            format: 'webp',
            quality: 82,
          }
        : {
            width: 1_440,
            height: 0,
            mode: 'fit-in',
            format: 'webp',
            quality: 85,
          },
    )
  },
})

const resolveMunicipalityBranding = async (
  runtime: MunicipalityDatabaseRuntime,
  municipality: ReadyMunicipality,
  imagorConfig?: ImagorConfig,
): Promise<Context['municipality']['branding']> => {
  const base = {
    metaTitle: municipality.branding.metaTitle,
    metaDescription: municipality.branding.metaDescription,
  }
  const requestedObjectIds = [
    municipality.branding.logoObjectId,
    municipality.branding.shareImageObjectId,
  ].filter((value): value is string => value !== null)

  if (!imagorConfig || requestedObjectIds.length === 0) {
    return { ...base, logoUrl: null, shareImageUrl: null }
  }

  const rows = await runtime.withTenantDatabase(municipality, (database) =>
    database
      .select({ id: storedObjects.id, objectKey: storedObjects.objectKey })
      .from(storedObjects)
      .where(
        and(
          inArray(storedObjects.id, [...new Set(requestedObjectIds)]),
          eq(storedObjects.municipalityId, municipality.id),
          eq(storedObjects.ownerFeature, 'municipality-profile'),
          eq(storedObjects.state, 'ready'),
          sql`${storedObjects.mediaType} like 'image/%'`,
        ),
      )
      .limit(3),
  )
  const objects = new Map(rows.map((row) => [row.id, row.objectKey]))
  const logoObjectKey = municipality.branding.logoObjectId
    ? objects.get(municipality.branding.logoObjectId)
    : undefined
  const shareImageObjectKey = municipality.branding.shareImageObjectId
    ? objects.get(municipality.branding.shareImageObjectId)
    : undefined

  return {
    ...base,
    logoUrl: logoObjectKey
      ? createImagorUrl(imagorConfig, municipality.id, logoObjectKey, {
          width: 320,
          height: 320,
          mode: 'fit-in',
          format: 'webp',
          quality: 88,
        })
      : null,
    shareImageUrl: shareImageObjectKey
      ? createImagorUrl(imagorConfig, municipality.id, shareImageObjectKey, {
          width: 1_200,
          height: 630,
          mode: 'crop',
          smart: true,
          format: 'webp',
          quality: 86,
        })
      : null,
  }
}

/**
 * Production ingress must replace the municipality hostname header rather
 * than append to or trust a client-provided value. Local development supplies
 * the fixed fictional municipality host explicitly. Browser-regression theme
 * aliases are injected only by the production-forbidden test runtime and keep
 * the resolved municipality/database route intact.
 */
export const createDatabaseContextFactory =
  (
    runtime: MunicipalityDatabaseRuntime,
    requestTokenVerifiers: RequestTokenVerifiers = {},
    objectStorage?: ObjectStorage,
    imagorConfig?: ImagorConfig,
    staticPagesSearchPublisher?: StaticPagesSearchPublisher,
    publicSearchClient?: Pick<MeilisearchClient, 'searchPublicFederated'>,
    geocodingGateway?: GeocodingGateway,
    newsSearchPublisher?: NewsSearchPublisher,
    calendarSearchPublisher?: CalendarSearchPublisher,
    documentsSearchPublisher?: DocumentsSearchPublisher,
    servicesSearchPublisher?: ServicesSearchPublisher,
    broadcastsSearchPublisher?: BroadcastsSearchPublisher,
    appealsSearchPublisher?: AppealsSearchPublisher,
    petitionsSearchPublisher?: PetitionsSearchPublisher,
    jobsSearchPublisher?: JobsSearchPublisher,
    investmentProjectsSearchPublisher?: InvestmentProjectsSearchPublisher,
    surveySearchPublisher?: SurveySearchPublisher,
    enterprisesRegistrySearchPublisher?: EnterprisesRegistrySearchPublisher,
    publicDiscussionsSearchPublisher?: PublicDiscussionsSearchPublisher,
    municipalityFeaturePublisher?: MunicipalityFeaturePublisher,
    organizationMembership?: OrganizationMembershipPort,
    documentsBulkPublisher?: DocumentsBulkPublisher,
    eDataSpendingSyncPublisher?: EDataSpendingSyncPublisher,
    openBudgetSyncPublisher?: OpenBudgetSyncPublisher,
    options: {
      readonly now?: (request: Request) => Date
      readonly browserRegressionPresentationAliases?: BrowserRegressionPresentationAliases
    } = {},
  ): ((request: Request, requestId: string) => Promise<Context>) =>
  async (request, requestId): Promise<Context> => {
    const requestUrl = new URL(request.url)
    const hostname =
      request.headers.get(municipalityHostnameHeader) ?? requestUrl.hostname
    const municipalityResolution = await resolveBrowserRegressionMunicipality(
      hostname,
      options.browserRegressionPresentationAliases,
      runtime.resolveReadyMunicipality,
    )

    if (!municipalityResolution) {
      throw new MunicipalityNotFoundError()
    }
    const { municipality, presentation } = municipalityResolution

    const now = options.now?.(request) ?? new Date()
    const [verifiedActor, municipalityBranding] = await Promise.all([
      resolveRequestActor(
        request,
        municipality.logtoOrganizationId,
        requestTokenVerifiers,
      ),
      resolveMunicipalityBranding(runtime, municipality, imagorConfig),
    ])
    const actor = await projectAuthenticatedActor(
      runtime,
      municipality,
      verifiedActor,
      now,
    )
    const memberProfileRepository = createMemberProfileRepository(
      runtime,
      municipality,
    )
    const staffProfileRepository = createStaffProfileRepository(
      runtime,
      municipality,
    )
    const currentMemberProfile =
      actor?.scopes.includes('member-profile:self') === true
        ? {
            ...(await memberProfileRepository.ensureForActor(actor.actorId, {
              actor: {
                id: actor.actorId,
                municipalityId: municipality.id,
                subject: actor.subject,
                organizationId: actor.organizationId,
                displayName: actor.displayName,
              },
              requestId,
              occurredAt: now,
            })),
            actorId: actor.actorId,
          }
        : null
    const municipalityProfileRepository = createMunicipalityProfileRepository(
      runtime,
      municipality,
    )
    const landingCurrentHead = createLandingCurrentHeadProvider(
      runtime,
      municipality,
      now,
    )
    const coreProjection = await createEconomicProfileCoreProjection(
      runtime,
      municipality,
      municipalityProfileRepository,
      landingCurrentHead,
    )
    const documentsRepository = createDocumentsRepository(runtime, municipality)

    return {
      actor,
      requestId,
      now,
      ...(actor && objectStorage
        ? {
            importMunicipality: (directory, manifest, progress) =>
              runtime.withTenantDatabase(municipality, (database) =>
                replaceMunicipalityData({
                  database,
                  directory,
                  manifest,
                  progress,
                  storage: objectStorage,
                  municipality,
                  actor,
                  requestId,
                  territorialUnits: coreProjection.territorialUnits,
                }),
              ),
          }
        : {}),
      municipalityFeatureRepository: createMunicipalityFeatureRepository(
        runtime,
        municipality,
      ),
      platformAdministrationRepository:
        runtime.platformAdministrationRepository,
      municipalityLegacyRouteRepository: {
        find: (fromPath) =>
          runtime.findMunicipalityLegacyRedirect(municipality.id, fromPath),
      },
      ...(municipalityFeaturePublisher ? { municipalityFeaturePublisher } : {}),
      ...(organizationMembership ? { organizationMembership } : {}),
      logtoMembershipOperationRepository:
        runtime.logtoMembershipOperationRepository,
      municipality: {
        id: municipality.id,
        key: municipality.key,
        name: municipality.name,
        shortName: municipality.shortName,
        regionName: municipality.regionName,
        timezone: municipality.timezone,
        locale: 'uk-UA',
        theme: presentation.theme,
        hostname: presentation.hostname,
        organizationId: municipality.logtoOrganizationId,
        branding: municipalityBranding,
        menuEnabled: municipality.menuEnabled,
        defaultFeatureKey: municipality.defaultFeatureKey,
        enabledFeatures: municipality.enabledFeatures.map((feature) => ({
          key: feature.key,
          navigationEnabled: feature.navigationEnabled,
          navigationOrder: feature.navigationOrder,
          adminNavigationEnabled: feature.adminNavigationEnabled,
          extendedNavigationEnabled: feature.extendedNavigationEnabled,
          extendedNavigationOrder: feature.extendedNavigationOrder,
        })),
        enabledFeatureKeys: municipality.enabledFeatures.map(
          (feature) => feature.key,
        ),
        availableFeatureKeys,
      },
      municipalityProfileRepository,
      municipalityHeadReader: createMunicipalityHeadReader(
        runtime,
        municipality,
        imagorConfig,
      ),
      ...(geocodingGateway ? { geocodingGateway } : {}),
      memberProfileRepository,
      staffProfileRepository,
      appealsRepository: createAppealsRepository(
        runtime,
        municipality,
        actor,
        currentMemberProfile,
        memberProfileRepository,
        coreProjection,
        objectStorage,
      ),
      broadcastsRepository: createBroadcastsRepository(
        runtime,
        municipality,
        imagorConfig,
      ),
      calendarRepository: createCalendarRepository(
        runtime,
        municipality,
        objectStorage,
        imagorConfig,
      ),
      ...(calendarSearchPublisher ? { calendarSearchPublisher } : {}),
      communityStructureRepository: createCommunityStructureRepository(
        runtime,
        municipality,
        objectStorage,
        imagorConfig,
      ),
      communityStructureDocumentResolver:
        createCommunityStructureDocumentResolver(documentsRepository),
      documentsRepository,
      ...(documentsBulkPublisher ? { documentsBulkPublisher } : {}),
      ...(documentsSearchPublisher ? { documentsSearchPublisher } : {}),
      // Product freshness policy remains deliberately unset until the
      // provider's update guarantees are verified.
      eDataSpendingFreshnessWindowMilliseconds: null,
      eDataSpendingRepository: createEDataSpendingRepository(
        runtime,
        municipality,
      ),
      ...(eDataSpendingSyncPublisher ? { eDataSpendingSyncPublisher } : {}),
      economicProfileRepository: createEconomicProfileRepository(
        runtime,
        municipality,
        objectStorage,
        imagorConfig,
      ),
      coreProjection,
      enterprisesRegistryRepository: createEnterprisesRegistryRepository(
        runtime,
        municipality,
        objectStorage,
        imagorConfig,
      ),
      enterprisesRegistryDocumentResolver:
        createEnterprisesRegistryDocumentResolver(documentsRepository),
      ...(enterprisesRegistrySearchPublisher
        ? { enterprisesRegistrySearchPublisher }
        : {}),
      genderEqualityRepository: createGenderEqualityRepository(
        runtime,
        municipality,
      ),
      budgetSimulatorRepository: createBudgetSimulatorRepository(
        runtime,
        municipality,
      ),
      participationBudgetRepository: createParticipationBudgetRepository(
        runtime,
        municipality,
      ),
      landingRepository: createLandingRepository(
        runtime,
        municipality,
        imagorConfig,
      ),
      landingCurrentHead,
      investmentProjectsRepository: createInvestmentProjectsRepository(
        runtime,
        municipality,
        objectStorage,
        imagorConfig,
      ),
      ...(investmentProjectsSearchPublisher
        ? { investmentProjectsSearchPublisher }
        : {}),
      jobsRepository: createJobsRepository(
        runtime,
        municipality,
        actor,
        currentMemberProfile,
        memberProfileRepository,
        objectStorage,
      ),
      ...(jobsSearchPublisher ? { jobsSearchPublisher } : {}),
      linksRepository: createLinksRepository(runtime, municipality),
      newsRepository: createNewsRepository(runtime, municipality, imagorConfig),
      ...(newsSearchPublisher ? { newsSearchPublisher } : {}),
      notificationAdministrationRepository:
        createNotificationAdministrationRepository(runtime, municipality),
      petitionsRepository: createPetitionsRepository(
        runtime,
        municipality,
        actor,
        currentMemberProfile,
        memberProfileRepository,
        objectStorage,
      ),
      ...(petitionsSearchPublisher ? { petitionsSearchPublisher } : {}),
      publicDiscussionsRepository: createPublicDiscussionsRepository(
        runtime,
        municipality,
        imagorConfig,
      ),
      ...(publicDiscussionsSearchPublisher
        ? { publicDiscussionsSearchPublisher }
        : {}),
      prozorroTendersRepository: createProzorroTendersRepository(
        runtime,
        municipality,
      ),
      openBudgetRepository: createOpenBudgetRepository(runtime, municipality),
      ...(openBudgetSyncPublisher ? { openBudgetSyncPublisher } : {}),
      ...(publicSearchClient ? { publicSearchClient } : {}),
      servicesRepository: createServicesRepository(
        runtime,
        municipality,
        imagorConfig,
      ),
      ...(servicesSearchPublisher ? { servicesSearchPublisher } : {}),
      ...(broadcastsSearchPublisher ? { broadcastsSearchPublisher } : {}),
      ...(appealsSearchPublisher ? { appealsSearchPublisher } : {}),
      staticPagesRepository: createStaticPagesRepository(runtime, municipality),
      surveyRepository: createSurveyRepository(
        runtime,
        municipality,
        objectStorage,
      ),
      ...(surveySearchPublisher ? { surveySearchPublisher } : {}),
      ...(staticPagesSearchPublisher ? { staticPagesSearchPublisher } : {}),
      ...(objectStorage
        ? {
            municipalityFeedbackUploader: createMunicipalityFeedbackUploader(
              runtime,
              municipality,
              objectStorage,
            ),
            municipalityFeedbackDownloadSigner:
              createMunicipalityFeedbackDownloadSigner(
                municipality,
                objectStorage,
              ),
            documentsDownloadSigner: createDocumentsDownloadSigner(
              municipality,
              objectStorage,
            ),
            openBudgetDownloadSigner: createOpenBudgetDownloadSigner(
              municipality,
              objectStorage,
            ),
            servicesDownloadSigner: createServicesDownloadSigner(
              municipality,
              objectStorage,
            ),
            staticPagesDownloadSigner: createStaticPagesDownloadSigner(
              municipality,
              objectStorage,
              imagorConfig,
            ),
            storedObjectUploader: createStoredObjectUploader(
              runtime,
              municipality,
              objectStorage,
            ),
          }
        : {}),
    }
  }

export const createLocalDatabaseRuntime = (): MunicipalityDatabaseRuntime => {
  const config = loadLocalDatabaseConfig()
  const tenantCredentials = new Map(
    config.testTenants.map((tenant) => [
      `${tenant.database}\0${tenant.user}`,
      tenant,
    ]),
  )

  return createMunicipalityDatabaseRuntime({
    platform: {
      connectionString: buildDatabaseUrl(config, config.platform),
      application_name: 'dosvit-api-platform',
      max: 4,
    },
    maxCachedTenantPools: 8,
    resolveTenantConnection: (route) => {
      const tenant =
        route.clusterKey === 'local-primary'
          ? tenantCredentials.get(
              `${route.databaseName}\0${route.databaseRole}`,
            )
          : undefined

      if (!tenant) {
        throw new Error(
          `No local tenant credential is configured for municipality ${route.municipalityId}`,
        )
      }

      return {
        host: config.host,
        port: config.port,
        password: tenant.password,
        connectionTimeoutMillis: 5_000,
      }
    },
    onPoolError: (error, route) => {
      console.error(
        route
          ? `Tenant database pool failed for ${route.municipalityId}`
          : 'Platform database pool failed',
        error,
      )
    },
  })
}
