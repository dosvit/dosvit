import type {
  JobAdminApplicationCreate,
  JobApplicationCreate,
  JobApplicationStatus,
  JobCategoryWrite,
  JobSettingsWrite,
  JobVacancyCreate,
  JobVacancyUpdate,
} from '@dosvit/contracts/jobs'
import { sanitizeRichText } from '@dosvit/rich-text'

import { jobsFeatureDefinition } from '../definition'
import type { JobsActor, JobsServerContext } from './context'
import { documentText } from './job-policy'
import type {
  PreparedJobApplication,
  PreparedJobVacancy,
  PreparedJobVacancyUpdate,
} from './model'
import type {
  JobCategoryUpdateInput,
  JobsFailure,
  JobsMutation,
  JobsResult,
} from './repository'

export type JobsUseCaseErrorCode =
  | 'NOT_FOUND'
  | 'FEATURE_DISABLED'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'CONFLICT'

export class JobsUseCaseError extends Error {
  readonly code: JobsUseCaseErrorCode

  constructor(code: JobsUseCaseErrorCode, message: string) {
    super(message)
    this.name = 'JobsUseCaseError'
    this.code = code
  }
}

const failureError = (failure: JobsFailure): JobsUseCaseError => {
  switch (failure.kind) {
    case 'not-found':
    case 'reference-not-found':
      return new JobsUseCaseError(
        'NOT_FOUND',
        'The Jobs record or reference was not found.',
      )
    case 'forbidden':
      return new JobsUseCaseError(
        'FORBIDDEN',
        'The Jobs record belongs to another municipality member.',
      )
    case 'profile-ineligible':
      return new JobsUseCaseError(
        'FORBIDDEN',
        'The municipality profile does not satisfy application requirements.',
      )
    case 'revision-conflict':
      return new JobsUseCaseError(
        'CONFLICT',
        'The record was changed by another request.',
      )
    case 'already-applied':
      return new JobsUseCaseError(
        'CONFLICT',
        'This member has already applied for the vacancy.',
      )
    case 'vacancy-closed':
      return new JobsUseCaseError(
        'CONFLICT',
        'The vacancy is not accepting applications.',
      )
    case 'file-invalid':
      return new JobsUseCaseError(
        'CONFLICT',
        'The PDF is unavailable, unsafe, or owned by another relation.',
      )
    case 'body-empty':
      return new JobsUseCaseError(
        'CONFLICT',
        'The text resume must contain visible text.',
      )
    case 'invalid-state':
    case 'category-conflict':
    case 'inactive-category':
    case 'nested-id-conflict':
      return new JobsUseCaseError(
        'CONFLICT',
        'The requested Jobs change conflicts with current data.',
      )
  }
}

const unwrap = <T>(result: JobsResult<T>): T => {
  if (result.kind === 'ok') return result.value
  throw failureError(result)
}

const enabled = (context: JobsServerContext): boolean =>
  context.municipality.enabledFeatureKeys.includes(jobsFeatureDefinition.key)

const assertPublicEnabled = (context: JobsServerContext): void => {
  if (!enabled(context)) {
    throw new JobsUseCaseError('NOT_FOUND', 'Jobs is unavailable.')
  }
}

const assertAdminEnabled = (context: JobsServerContext): void => {
  if (!enabled(context)) {
    throw new JobsUseCaseError(
      'FEATURE_DISABLED',
      'Jobs is disabled for this municipality.',
    )
  }
}

const member = (context: JobsServerContext): JobsActor => {
  if (!context.actor) {
    throw new JobsUseCaseError('UNAUTHORIZED', 'Authentication is required.')
  }
  if (
    context.municipality.organizationId === null ||
    context.actor.organizationId !== context.municipality.organizationId
  ) {
    throw new JobsUseCaseError(
      'FORBIDDEN',
      'Municipality organization membership is required.',
    )
  }
  return context.actor
}

const permitted = (
  context: JobsServerContext,
  permission: string,
): JobsActor => {
  const actor = member(context)
  if (!actor.scopes.includes(permission)) {
    throw new JobsUseCaseError(
      'FORBIDDEN',
      `Permission ${permission} is required.`,
    )
  }
  return actor
}

const mutationFor = (
  context: JobsServerContext,
  actor: JobsActor,
): JobsMutation => ({
  actor: {
    actorId: actor.actorId,
    municipalityId: context.municipality.id,
    subject: actor.subject,
    organizationId: actor.organizationId,
    displayName: actor.displayName,
  },
  requestId: context.requestId,
  occurredAt: context.now,
})

const prepareVacancyContent = (input: JobVacancyCreate | JobVacancyUpdate) => {
  const experience = sanitizeRichText(input.experience)
  const legislation = sanitizeRichText(input.legislationKnowledge)
  return {
    experience: experience.document,
    experienceHtml: experience.html,
    experienceText: documentText(experience.document),
    legislationKnowledge: legislation.document,
    legislationKnowledgeHtml: legislation.html,
    legislationKnowledgeText: documentText(legislation.document),
  }
}

const prepareVacancyCreate = (input: JobVacancyCreate): PreparedJobVacancy => ({
  ...structuredClone(input),
  ...prepareVacancyContent(input),
})

const prepareVacancyUpdate = (
  input: JobVacancyUpdate,
): PreparedJobVacancyUpdate => ({
  ...structuredClone(input),
  ...prepareVacancyContent(input),
})

const prepareApplication = (
  input: JobApplicationCreate,
): PreparedJobApplication => {
  if (input.resume.kind === 'file') {
    return {
      vacancyId: input.vacancyId,
      accompanyingText: input.accompanyingText,
      resume: { kind: 'file', objectId: input.resume.objectId },
    }
  }
  const resume = sanitizeRichText(input.resume.document)
  return {
    vacancyId: input.vacancyId,
    accompanyingText: input.accompanyingText,
    resume: {
      kind: 'text' as const,
      document: resume.document,
      html: resume.html,
      text: documentText(resume.document),
    },
  }
}

export const createJobsUseCases = (context: JobsServerContext) => {
  const repository = context.jobsRepository

  const requestVacancyProjection = async (
    action: 'create-vacancy' | 'update-vacancy' | 'transition-vacancy',
    targetId: string,
  ): Promise<void> => {
    await context.jobsSearchPublisher?.requestVacancyProjection({
      municipalityId: context.municipality.id,
      requestId: context.requestId,
      action,
      targetId,
    })
  }

  const requestJobsRebuild = async (
    action: 'create-category' | 'update-category' | 'set-category-active',
    targetId: string,
  ): Promise<void> => {
    await context.jobsSearchPublisher?.requestJobsRebuild({
      municipalityId: context.municipality.id,
      requestId: context.requestId,
      action,
      targetId,
    })
  }

  const readAdmin = (): JobsActor => {
    assertAdminEnabled(context)
    return permitted(context, jobsFeatureDefinition.permissions.read)
  }

  const vacancyWriter = (): JobsActor => {
    assertAdminEnabled(context)
    return permitted(context, jobsFeatureDefinition.permissions.write)
  }

  const applicationAdmin = (): JobsActor => {
    assertAdminEnabled(context)
    return permitted(context, jobsFeatureDefinition.permissions.applications)
  }

  const categoryAdmin = (): JobsActor => {
    assertAdminEnabled(context)
    return permitted(context, jobsFeatureDefinition.permissions.dictionaries)
  }

  return {
    vacancies: {
      list: async (
        input: Parameters<typeof repository.listPublicVacancies>[0],
      ) => {
        assertPublicEnabled(context)
        return repository.listPublicVacancies(input, context.now)
      },
      get: async (id: string) => {
        assertPublicEnabled(context)
        const actorId =
          context.actor?.organizationId === context.municipality.organizationId
            ? context.actor.actorId
            : null
        const vacancy = await repository.findPublicVacancy(
          id,
          actorId,
          context.now,
        )
        if (!vacancy) {
          throw new JobsUseCaseError(
            'NOT_FOUND',
            'Public vacancy was not found.',
          )
        }
        return vacancy
      },
      facets: async () => {
        assertPublicEnabled(context)
        return repository.publicFacets(context.now)
      },
    },
    applications: {
      create: async (input: JobApplicationCreate) => {
        assertPublicEnabled(context)
        const actor = member(context)
        return unwrap(
          await repository.createMine(
            prepareApplication(input),
            mutationFor(context, actor),
          ),
        )
      },
      mine: async (input: Parameters<typeof repository.listMine>[1]) => {
        assertPublicEnabled(context)
        const actor = member(context)
        return repository.listMine(actor.actorId, input, context.now)
      },
      getMine: async (id: string) => {
        assertPublicEnabled(context)
        const actor = member(context)
        return unwrap(await repository.findMine(actor.actorId, id, context.now))
      },
    },
    media: {
      downloadCompetitionResult: async (relationId: string) => {
        assertPublicEnabled(context)
        const download = await repository.downloadCompetitionResult(
          relationId,
          context.now,
        )
        if (!download) {
          throw new JobsUseCaseError(
            'NOT_FOUND',
            'Public competition result was not found.',
          )
        }
        return download
      },
      downloadOwnResume: async (relationId: string) => {
        assertPublicEnabled(context)
        const actor = member(context)
        return unwrap(
          await repository.downloadOwnResume(
            actor.actorId,
            relationId,
            context.now,
          ),
        )
      },
    },
    admin: {
      references: async () => {
        readAdmin()
        return repository.adminReferences()
      },
      settings: {
        get: async () => {
          assertAdminEnabled(context)
          permitted(context, jobsFeatureDefinition.permissions.settings)
          return repository.getSettings()
        },
        update: async (expectedRevision: number, data: JobSettingsWrite) => {
          assertAdminEnabled(context)
          const actor = permitted(
            context,
            jobsFeatureDefinition.permissions.settings,
          )
          return unwrap(
            await repository.updateSettings(
              expectedRevision,
              data,
              mutationFor(context, actor),
            ),
          )
        },
      },
      vacancies: {
        list: async (
          input: Parameters<typeof repository.listAdminVacancies>[0],
        ) => {
          readAdmin()
          return repository.listAdminVacancies(input, context.now)
        },
        get: async (id: string) => {
          readAdmin()
          const vacancy = await repository.findAdminVacancy(id, context.now)
          if (!vacancy) {
            throw new JobsUseCaseError('NOT_FOUND', 'Vacancy was not found.')
          }
          return vacancy
        },
        create: async (input: JobVacancyCreate) => {
          const actor = vacancyWriter()
          const saved = unwrap(
            await repository.createVacancy(
              prepareVacancyCreate(input),
              mutationFor(context, actor),
            ),
          )
          await requestVacancyProjection('create-vacancy', saved.id)
          return saved
        },
        update: async (input: JobVacancyUpdate) => {
          const actor = vacancyWriter()
          const saved = unwrap(
            await repository.updateVacancy(
              prepareVacancyUpdate(input),
              mutationFor(context, actor),
            ),
          )
          await requestVacancyProjection('update-vacancy', saved.id)
          return saved
        },
        transition: async (
          id: string,
          expectedRevision: number,
          command: 'publish' | 'archive' | 'restore',
        ) => {
          assertAdminEnabled(context)
          const actor = permitted(
            context,
            jobsFeatureDefinition.permissions.publish,
          )
          const saved = unwrap(
            await repository.transitionVacancy(
              id,
              expectedRevision,
              command,
              mutationFor(context, actor),
            ),
          )
          await requestVacancyProjection('transition-vacancy', saved.id)
          return saved
        },
      },
      applications: {
        list: async (
          input: Parameters<typeof repository.listAdminApplications>[0],
        ) => {
          applicationAdmin()
          return repository.listAdminApplications(input, context.now)
        },
        get: async (id: string) => {
          applicationAdmin()
          const application = await repository.findAdminApplication(
            id,
            context.now,
          )
          if (!application) {
            throw new JobsUseCaseError(
              'NOT_FOUND',
              'Application was not found.',
            )
          }
          return application
        },
        create: async (input: JobAdminApplicationCreate) => {
          const actor = applicationAdmin()
          const { memberProfileId, initialStatus, ...applicationInput } = input
          return unwrap(
            await repository.createForMember(
              memberProfileId,
              initialStatus,
              prepareApplication(applicationInput),
              mutationFor(context, actor),
            ),
          )
        },
        updateStatus: async (
          id: string,
          expectedRevision: number,
          status: JobApplicationStatus,
        ) => {
          const actor = applicationAdmin()
          return unwrap(
            await repository.updateApplicationStatus(
              id,
              expectedRevision,
              status,
              mutationFor(context, actor),
            ),
          )
        },
        updateNotes: async (
          id: string,
          expectedRevision: number,
          internalNotes: Parameters<
            typeof repository.updateApplicationNotes
          >[2],
        ) => {
          const actor = applicationAdmin()
          const sanitized = sanitizeRichText(internalNotes)
          return unwrap(
            await repository.updateApplicationNotes(
              id,
              expectedRevision,
              sanitized.document,
              sanitized.html,
              mutationFor(context, actor),
            ),
          )
        },
        downloadResume: async (relationId: string) => {
          applicationAdmin()
          const download = await repository.downloadApplicationResume(
            relationId,
            context.now,
          )
          if (!download) {
            throw new JobsUseCaseError(
              'NOT_FOUND',
              'Application resume was not found.',
            )
          }
          return download
        },
      },
      categories: {
        list: async (includeInactive: boolean) => {
          categoryAdmin()
          return repository.listCategories(includeInactive)
        },
        create: async (input: JobCategoryWrite) => {
          const actor = categoryAdmin()
          const saved = unwrap(
            await repository.createCategory(input, mutationFor(context, actor)),
          )
          await requestJobsRebuild('create-category', saved.id)
          return saved
        },
        update: async (input: JobCategoryUpdateInput) => {
          const actor = categoryAdmin()
          const saved = unwrap(
            await repository.updateCategory(input, mutationFor(context, actor)),
          )
          await requestJobsRebuild('update-category', saved.id)
          return saved
        },
        setActive: async (
          id: string,
          expectedRevision: number,
          active: boolean,
        ) => {
          const actor = categoryAdmin()
          const saved = unwrap(
            await repository.setCategoryActive(
              id,
              expectedRevision,
              active,
              mutationFor(context, actor),
            ),
          )
          await requestJobsRebuild('set-category-active', saved.id)
          return saved
        },
      },
      statistics: async () => {
        assertAdminEnabled(context)
        permitted(context, jobsFeatureDefinition.permissions.statistics)
        return repository.statistics(context.now)
      },
    },
  }
}
