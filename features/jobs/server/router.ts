import { jobsContract } from '@dosvit/contracts/jobs'
import { implement, ORPCError } from '@orpc/server'

import type { JobsServerContext } from './context'
import { createJobsUseCases, JobsUseCaseError } from './use-cases'

const os = implement(jobsContract).$context<JobsServerContext>()

const execute = async <T>(operation: () => Promise<T>): Promise<T> => {
  try {
    return await operation()
  } catch (error) {
    if (!(error instanceof JobsUseCaseError)) throw error
    switch (error.code) {
      case 'NOT_FOUND':
        throw new ORPCError('NOT_FOUND', { message: error.message })
      case 'FEATURE_DISABLED':
        throw new ORPCError('FEATURE_DISABLED', { message: error.message })
      case 'UNAUTHORIZED':
        throw new ORPCError('UNAUTHORIZED', { message: error.message })
      case 'FORBIDDEN':
        throw new ORPCError('FORBIDDEN', { message: error.message })
      case 'CONFLICT':
        throw new ORPCError('CONFLICT', { message: error.message })
    }
  }
}

export const jobsRouter = os.router({
  vacancies: {
    list: os.vacancies.list.handler(({ context, input }) =>
      execute(() => createJobsUseCases(context).vacancies.list(input)),
    ),
    get: os.vacancies.get.handler(({ context, input }) =>
      execute(() => createJobsUseCases(context).vacancies.get(input.id)),
    ),
    facets: os.vacancies.facets.handler(({ context }) =>
      execute(() => createJobsUseCases(context).vacancies.facets()),
    ),
  },
  applications: {
    create: os.applications.create.handler(({ context, input }) =>
      execute(() => createJobsUseCases(context).applications.create(input)),
    ),
    mine: os.applications.mine.handler(({ context, input }) =>
      execute(() => createJobsUseCases(context).applications.mine(input)),
    ),
    getMine: os.applications.getMine.handler(({ context, input }) =>
      execute(() => createJobsUseCases(context).applications.getMine(input.id)),
    ),
  },
  media: {
    downloadCompetitionResult: os.media.downloadCompetitionResult.handler(
      ({ context, input }) =>
        execute(() =>
          createJobsUseCases(context).media.downloadCompetitionResult(
            input.relationId,
          ),
        ),
    ),
    downloadOwnResume: os.media.downloadOwnResume.handler(
      ({ context, input }) =>
        execute(() =>
          createJobsUseCases(context).media.downloadOwnResume(input.relationId),
        ),
    ),
  },
  admin: {
    references: os.admin.references.handler(({ context }) =>
      execute(() => createJobsUseCases(context).admin.references()),
    ),
    settings: {
      get: os.admin.settings.get.handler(({ context }) =>
        execute(() => createJobsUseCases(context).admin.settings.get()),
      ),
      update: os.admin.settings.update.handler(({ context, input }) =>
        execute(() =>
          createJobsUseCases(context).admin.settings.update(
            input.expectedRevision,
            input.data,
          ),
        ),
      ),
    },
    vacancies: {
      list: os.admin.vacancies.list.handler(({ context, input }) =>
        execute(() => createJobsUseCases(context).admin.vacancies.list(input)),
      ),
      get: os.admin.vacancies.get.handler(({ context, input }) =>
        execute(() =>
          createJobsUseCases(context).admin.vacancies.get(input.id),
        ),
      ),
      create: os.admin.vacancies.create.handler(({ context, input }) =>
        execute(() =>
          createJobsUseCases(context).admin.vacancies.create(input),
        ),
      ),
      update: os.admin.vacancies.update.handler(({ context, input }) =>
        execute(() =>
          createJobsUseCases(context).admin.vacancies.update(input),
        ),
      ),
      publish: os.admin.vacancies.publish.handler(({ context, input }) =>
        execute(() =>
          createJobsUseCases(context).admin.vacancies.transition(
            input.id,
            input.expectedRevision,
            'publish',
          ),
        ),
      ),
      archive: os.admin.vacancies.archive.handler(({ context, input }) =>
        execute(() =>
          createJobsUseCases(context).admin.vacancies.transition(
            input.id,
            input.expectedRevision,
            'archive',
          ),
        ),
      ),
      restore: os.admin.vacancies.restore.handler(({ context, input }) =>
        execute(() =>
          createJobsUseCases(context).admin.vacancies.transition(
            input.id,
            input.expectedRevision,
            'restore',
          ),
        ),
      ),
    },
    applications: {
      list: os.admin.applications.list.handler(({ context, input }) =>
        execute(() =>
          createJobsUseCases(context).admin.applications.list(input),
        ),
      ),
      get: os.admin.applications.get.handler(({ context, input }) =>
        execute(() =>
          createJobsUseCases(context).admin.applications.get(input.id),
        ),
      ),
      create: os.admin.applications.create.handler(({ context, input }) =>
        execute(() =>
          createJobsUseCases(context).admin.applications.create(input),
        ),
      ),
      updateStatus: os.admin.applications.updateStatus.handler(
        ({ context, input }) =>
          execute(() =>
            createJobsUseCases(context).admin.applications.updateStatus(
              input.id,
              input.expectedRevision,
              input.status,
            ),
          ),
      ),
      updateNotes: os.admin.applications.updateNotes.handler(
        ({ context, input }) =>
          execute(() =>
            createJobsUseCases(context).admin.applications.updateNotes(
              input.id,
              input.expectedRevision,
              input.internalNotes,
            ),
          ),
      ),
      downloadResume: os.admin.applications.downloadResume.handler(
        ({ context, input }) =>
          execute(() =>
            createJobsUseCases(context).admin.applications.downloadResume(
              input.relationId,
            ),
          ),
      ),
    },
    categories: {
      list: os.admin.categories.list.handler(({ context, input }) =>
        execute(() =>
          createJobsUseCases(context).admin.categories.list(
            input.includeInactive,
          ),
        ),
      ),
      create: os.admin.categories.create.handler(({ context, input }) =>
        execute(() =>
          createJobsUseCases(context).admin.categories.create(input),
        ),
      ),
      update: os.admin.categories.update.handler(({ context, input }) =>
        execute(() =>
          createJobsUseCases(context).admin.categories.update(input),
        ),
      ),
      deactivate: os.admin.categories.deactivate.handler(({ context, input }) =>
        execute(() =>
          createJobsUseCases(context).admin.categories.setActive(
            input.id,
            input.expectedRevision,
            false,
          ),
        ),
      ),
      reactivate: os.admin.categories.reactivate.handler(({ context, input }) =>
        execute(() =>
          createJobsUseCases(context).admin.categories.setActive(
            input.id,
            input.expectedRevision,
            true,
          ),
        ),
      ),
    },
    statistics: os.admin.statistics.handler(({ context }) =>
      execute(() => createJobsUseCases(context).admin.statistics()),
    ),
  },
})
