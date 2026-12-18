import type { MunicipalityHead } from '@dosvit/contracts/municipality-profile'
import type { ReadyStoredObject } from '@dosvit/contracts/stored-objects'
import type {
  MunicipalityFeedbackAttachmentDescriptor,
  MunicipalityProfileRepository,
} from './repository'

export type AuthenticatedActor = {
  readonly actorId: string
  readonly displayName: string | null
  readonly subject: string
  readonly organizationId: string
  readonly scopes: readonly string[]
}

export type SelectedMunicipality = {
  readonly id: string
  readonly organizationId: string | null
  readonly enabledFeatureKeys: readonly string[]
}

export type MunicipalityHeadReader = {
  readonly getCurrent: (now: Date) => Promise<MunicipalityHead | null>
}

export type MunicipalityFeedbackUploader = {
  readonly upload: (file: File, occurredAt: Date) => Promise<ReadyStoredObject>
}

export type MunicipalityFeedbackDownloadSigner = {
  readonly createDownloadUrl: (
    attachment: MunicipalityFeedbackAttachmentDescriptor,
    expiresInSeconds: number,
  ) => Promise<string>
}

/**
 * The API host must satisfy this context for every municipality-profile
 * request. Database selection and Logto organization resolution happen before
 * feature procedures run.
 */
export type MunicipalityProfileServerContext = {
  readonly actor: AuthenticatedActor | null
  readonly municipality: SelectedMunicipality
  readonly requestId: string
  readonly now: Date
  readonly municipalityProfileRepository: MunicipalityProfileRepository
  readonly municipalityHeadReader: MunicipalityHeadReader
  readonly municipalityFeedbackUploader?: MunicipalityFeedbackUploader
  readonly municipalityFeedbackDownloadSigner?: MunicipalityFeedbackDownloadSigner
}
