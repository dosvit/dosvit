import { appealsContract } from '@dosvit/contracts/appeals'
import { implement, ORPCError } from '@orpc/server'

import type { AppealsServerContext } from './context'
import { AppealsUseCaseError, createAppealsUseCases } from './use-cases'

const os = implement(appealsContract).$context<AppealsServerContext>()

const execute = async <T>(operation: () => Promise<T>): Promise<T> => {
  try {
    return await operation()
  } catch (error) {
    if (!(error instanceof AppealsUseCaseError)) {
      throw error
    }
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

export const appealsRouter = os.router({
  public: {
    overview: os.public.overview.handler(({ context }) =>
      execute(() => createAppealsUseCases(context).public.overview()),
    ),
    topics: os.public.topics.handler(({ context }) =>
      execute(() => createAppealsUseCases(context).public.topics()),
    ),
    list: os.public.list.handler(({ context, input }) =>
      execute(() => createAppealsUseCases(context).public.list(input)),
    ),
    get: os.public.get.handler(({ context, input }) =>
      execute(() => createAppealsUseCases(context).public.get(input.id)),
    ),
    rules: os.public.rules.handler(({ context }) =>
      execute(() => createAppealsUseCases(context).public.rules()),
    ),
    terms: os.public.terms.handler(({ context }) =>
      execute(() => createAppealsUseCases(context).public.terms()),
    ),
    download: os.public.download.handler(({ context, input }) =>
      execute(() =>
        createAppealsUseCases(context).public.download(input.relationId),
      ),
    ),
  },
  member: {
    listMine: os.member.listMine.handler(({ context, input }) =>
      execute(() => createAppealsUseCases(context).member.listMine(input)),
    ),
    getMine: os.member.getMine.handler(({ context, input }) =>
      execute(() => createAppealsUseCases(context).member.getMine(input.id)),
    ),
    createMine: os.member.createMine.handler(({ context, input }) =>
      execute(() => createAppealsUseCases(context).member.createMine(input)),
    ),
    downloadMine: os.member.downloadMine.handler(({ context, input }) =>
      execute(() =>
        createAppealsUseCases(context).member.downloadMine(input.relationId),
      ),
    ),
  },
  admin: {
    references: os.admin.references.handler(({ context }) =>
      execute(() => createAppealsUseCases(context).admin.references()),
    ),
    list: os.admin.list.handler(({ context, input }) =>
      execute(() => createAppealsUseCases(context).admin.list(input)),
    ),
    get: os.admin.get.handler(({ context, input }) =>
      execute(() => createAppealsUseCases(context).admin.get(input.id)),
    ),
    createForMember: os.admin.createForMember.handler(({ context, input }) =>
      execute(() =>
        createAppealsUseCases(context).admin.createForMember(input),
      ),
    ),
    updateContent: os.admin.updateContent.handler(({ context, input }) =>
      execute(() => createAppealsUseCases(context).admin.updateContent(input)),
    ),
    transition: os.admin.transition.handler(({ context, input }) =>
      execute(() => createAppealsUseCases(context).admin.transition(input)),
    ),
    download: os.admin.download.handler(({ context, input }) =>
      execute(() =>
        createAppealsUseCases(context).admin.download(input.relationId),
      ),
    ),
    topics: {
      list: os.admin.topics.list.handler(({ context, input }) =>
        execute(async () => {
          const values = await createAppealsUseCases(
            context,
          ).admin.listDictionary('topic', input.includeInactive)
          return values.filter((value) => !('behavior' in value))
        }),
      ),
      create: os.admin.topics.create.handler(({ context, input }) =>
        execute(async () => {
          const value = await createAppealsUseCases(
            context,
          ).admin.createDictionary('topic', input)
          if ('behavior' in value) {
            throw new Error('Topic command returned a status.')
          }
          return value
        }),
      ),
      update: os.admin.topics.update.handler(({ context, input }) =>
        execute(async () => {
          const value = await createAppealsUseCases(
            context,
          ).admin.updateDictionary('topic', input)
          if ('behavior' in value) {
            throw new Error('Topic command returned a status.')
          }
          return value
        }),
      ),
      deactivate: os.admin.topics.deactivate.handler(({ context, input }) =>
        execute(async () => {
          const value = await createAppealsUseCases(
            context,
          ).admin.setDictionaryActive('topic', input, false)
          if ('behavior' in value) {
            throw new Error('Topic command returned a status.')
          }
          return value
        }),
      ),
      reactivate: os.admin.topics.reactivate.handler(({ context, input }) =>
        execute(async () => {
          const value = await createAppealsUseCases(
            context,
          ).admin.setDictionaryActive('topic', input, true)
          if ('behavior' in value) {
            throw new Error('Topic command returned a status.')
          }
          return value
        }),
      ),
    },
    statuses: {
      list: os.admin.statuses.list.handler(({ context, input }) =>
        execute(async () => {
          const values = await createAppealsUseCases(
            context,
          ).admin.listDictionary('status', input.includeInactive)
          return values.filter((value) => 'behavior' in value)
        }),
      ),
      create: os.admin.statuses.create.handler(({ context, input }) =>
        execute(async () => {
          const value = await createAppealsUseCases(
            context,
          ).admin.createDictionary('status', input)
          if (!('behavior' in value)) {
            throw new Error('Status command returned a topic.')
          }
          return value
        }),
      ),
      update: os.admin.statuses.update.handler(({ context, input }) =>
        execute(async () => {
          const value = await createAppealsUseCases(
            context,
          ).admin.updateDictionary('status', input)
          if (!('behavior' in value)) {
            throw new Error('Status command returned a topic.')
          }
          return value
        }),
      ),
      deactivate: os.admin.statuses.deactivate.handler(({ context, input }) =>
        execute(async () => {
          const value = await createAppealsUseCases(
            context,
          ).admin.setDictionaryActive('status', input, false)
          if (!('behavior' in value)) {
            throw new Error('Status command returned a topic.')
          }
          return value
        }),
      ),
      reactivate: os.admin.statuses.reactivate.handler(({ context, input }) =>
        execute(async () => {
          const value = await createAppealsUseCases(
            context,
          ).admin.setDictionaryActive('status', input, true)
          if (!('behavior' in value)) {
            throw new Error('Status command returned a topic.')
          }
          return value
        }),
      ),
    },
    workflow: {
      replace: os.admin.workflow.replace.handler(({ context, input }) =>
        execute(() =>
          createAppealsUseCases(context).admin.replaceWorkflow(
            input.expectedRevision,
            input.transitions,
          ),
        ),
      ),
    },
    settings: {
      get: os.admin.settings.get.handler(({ context }) =>
        execute(() => createAppealsUseCases(context).admin.getSettings()),
      ),
      update: os.admin.settings.update.handler(({ context, input }) =>
        execute(() =>
          createAppealsUseCases(context).admin.updateSettings(
            input.expectedRevision,
            input.data,
          ),
        ),
      ),
    },
    statistics: os.admin.statistics.handler(({ context, input }) =>
      execute(() => createAppealsUseCases(context).admin.statistics(input)),
    ),
    export: os.admin.export.handler(({ context, input }) =>
      execute(() => createAppealsUseCases(context).admin.exportRows(input)),
    ),
    notifications: {
      list: os.admin.notifications.list.handler(({ context, input }) =>
        execute(() =>
          createAppealsUseCases(context).admin.listNotifications(input),
        ),
      ),
      retry: os.admin.notifications.retry.handler(({ context, input }) =>
        execute(() =>
          createAppealsUseCases(context).admin.retryNotification(
            input.deliveryId,
          ),
        ),
      ),
    },
  },
})
