import type { Client } from 'pg'

import type { AppealsObjectTransfer } from '../appeals/appeals-object-transfer'
import type { BroadcastsObjectTransfer } from '../broadcasts/broadcasts-object-transfer'
import type { CalendarObjectTransfer } from '../calendar/calendar-object-transfer'
import type { CommunityStructureObjectTransfer } from '../community-structure/community-structure-object-transfer'
import type { DocumentsObjectTransfer } from '../documents/documents-object-transfer'
import type { EconomicProfileObjectTransfer } from '../economic-profile/economic-profile-object-transfer'
import type { EnterprisesRegistryObjectTransfer } from '../enterprises-registry/enterprises-registry-object-transfer'
import type { InvestmentProjectsObjectTransfer } from '../invest-projects/invest-projects-object-transfer'
import type { JobsObjectTransfer } from '../jobs/jobs-object-transfer'
import type { LandingObjectTransfer } from '../landing/landing-object-transfer'
import { createArchiveObjectReader } from '../municipality-transfer/archived-objects'
import type { NewsObjectTransfer } from '../news/news-object-transfer'
import type { OpenBudgetObjectTransfer } from '../open-budget/open-budget-object-transfer'
import type { PetitionsObjectTransfer } from '../petitions/petitions-object-transfer'
import type { PublicDiscussionsObjectTransfer } from '../public-discussions/public-discussions-object-transfer'
import type { ServicesObjectTransfer } from '../services/services-object-transfer'
import type { StaticPagesObjectTransfer } from '../static-pages/static-pages-object-transfer'
import type { SurveyObjectTransfer } from '../survey/survey-object-transfer'
import {
  createRepositoryS3ObjectTransfer,
  type RepositoryS3ObjectTransfer,
} from './repository-s3-object-transfer'
import type { LegacyS3BucketClientFactory } from './s3-bucket-client'
import {
  readLegacyS3Limits,
  readLegacyS3ObjectTransferConfig,
  readLegacyTargetS3Config,
} from './s3-object-transfer-config'

type Environment = Readonly<Record<string, string | undefined>>

export type FeatureS3ObjectTransferFactoryInput = {
  readonly createBucketClient?: LegacyS3BucketClientFactory | undefined
  readonly environment: Environment
  readonly metadataExists?: ((objectId: string) => Promise<boolean>) | undefined
}

export const createStoredObjectMetadataExists =
  (client: Client) =>
  async (objectId: string): Promise<boolean> =>
    (
      await client.query<{ readonly found: boolean }>({
        text: 'select exists(select 1 from stored_objects where id = $1) as found',
        values: [objectId],
      })
    ).rows[0]?.found === true

const createTransfer = (
  input: FeatureS3ObjectTransferFactoryInput,
): RepositoryS3ObjectTransfer => {
  const archive = input.environment.DOSVIT_MIGRATION_ARCHIVE_DIRECTORY
  const limits = readLegacyS3Limits(input.environment)
  return createRepositoryS3ObjectTransfer({
    config: archive
      ? {
          limits,
          ...(input.environment.DOSVIT_MIGRATION_ARCHIVE_MODE === 'apply'
            ? { target: readLegacyTargetS3Config(input.environment) }
            : {}),
        }
      : readLegacyS3ObjectTransferConfig(input.environment),
    ...(archive
      ? {
          reader: createArchiveObjectReader(
            archive,
            input.environment.DOSVIT_MIGRATION_ARCHIVE_FEATURE,
            limits.maxObjectBytes,
          ),
        }
      : {}),
    ...(input.createBucketClient
      ? { createBucketClient: input.createBucketClient }
      : {}),
    ...(input.metadataExists ? { metadataExists: input.metadataExists } : {}),
  })
}

export const createAppealsS3ObjectTransfer = (
  input: FeatureS3ObjectTransferFactoryInput,
): AppealsObjectTransfer => createTransfer(input)

export const createBroadcastsS3ObjectTransfer = (
  input: FeatureS3ObjectTransferFactoryInput,
): BroadcastsObjectTransfer => createTransfer(input)

export const createCalendarS3ObjectTransfer = (
  input: FeatureS3ObjectTransferFactoryInput,
): CalendarObjectTransfer => createTransfer(input)

export const createCommunityStructureS3ObjectTransfer = (
  input: FeatureS3ObjectTransferFactoryInput,
): CommunityStructureObjectTransfer => createTransfer(input)

export const createDocumentsS3ObjectTransfer = (
  input: FeatureS3ObjectTransferFactoryInput,
): DocumentsObjectTransfer => createTransfer(input)

export const createEconomicProfileS3ObjectTransfer = (
  input: FeatureS3ObjectTransferFactoryInput,
): EconomicProfileObjectTransfer => createTransfer(input)

export const createEnterprisesRegistryS3ObjectTransfer = (
  input: FeatureS3ObjectTransferFactoryInput,
): EnterprisesRegistryObjectTransfer => createTransfer(input)

export const createInvestmentProjectsS3ObjectTransfer = (
  input: FeatureS3ObjectTransferFactoryInput,
): InvestmentProjectsObjectTransfer => createTransfer(input)

export const createJobsS3ObjectTransfer = (
  input: FeatureS3ObjectTransferFactoryInput,
): JobsObjectTransfer => createTransfer(input)

export const createLandingS3ObjectTransfer = (
  input: FeatureS3ObjectTransferFactoryInput,
): LandingObjectTransfer => createTransfer(input)

export const createNewsS3ObjectTransfer = (
  input: FeatureS3ObjectTransferFactoryInput,
): NewsObjectTransfer => createTransfer(input)

export const createOpenBudgetS3ObjectTransfer = (
  input: FeatureS3ObjectTransferFactoryInput,
): OpenBudgetObjectTransfer => createTransfer(input)

export const createPetitionsS3ObjectTransfer = (
  input: FeatureS3ObjectTransferFactoryInput,
): PetitionsObjectTransfer => createTransfer(input)

export const createPublicDiscussionsS3ObjectTransfer = (
  input: FeatureS3ObjectTransferFactoryInput,
): PublicDiscussionsObjectTransfer => createTransfer(input)

export const createServicesS3ObjectTransfer = (
  input: FeatureS3ObjectTransferFactoryInput,
): ServicesObjectTransfer => createTransfer(input)

export const createStaticPagesS3ObjectTransfer = (
  input: FeatureS3ObjectTransferFactoryInput,
): StaticPagesObjectTransfer => createTransfer(input)

export const createSurveyS3ObjectTransfer = (
  input: FeatureS3ObjectTransferFactoryInput,
): SurveyObjectTransfer => createTransfer(input)
