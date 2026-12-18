import type { JobsRepository } from './repository'

export type JobsActor = {
  readonly actorId: string
  readonly displayName: string | null
  readonly subject: string
  readonly organizationId: string
  readonly scopes: readonly string[]
}

export type JobsMunicipality = {
  readonly id: string
  readonly organizationId: string | null
  readonly enabledFeatureKeys: readonly string[]
}

export type JobsSearchAction =
  | 'create-vacancy'
  | 'update-vacancy'
  | 'transition-vacancy'
  | 'create-category'
  | 'update-category'
  | 'set-category-active'

export type JobsSearchMutation = {
  readonly municipalityId: string
  readonly requestId: string
  readonly action: JobsSearchAction
  readonly targetId: string
}

export type JobsSearchPublisher = {
  readonly requestVacancyProjection: (
    mutation: JobsSearchMutation,
  ) => Promise<void>
  readonly requestJobsRebuild: (mutation: JobsSearchMutation) => Promise<void>
}

/** The host resolves the municipality database before Jobs code runs. */
export type JobsServerContext = {
  readonly actor: JobsActor | null
  readonly municipality: JobsMunicipality
  readonly requestId: string
  readonly now: Date
  readonly jobsRepository: JobsRepository
  readonly jobsSearchPublisher?: JobsSearchPublisher
}
