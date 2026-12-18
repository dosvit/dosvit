import { petitionsContract } from '@dosvit/contracts/petitions'
import { implement, ORPCError } from '@orpc/server'

import type { PetitionsServerContext } from './context'
import { createPetitionsUseCases, PetitionsUseCaseError } from './use-cases'

const os = implement(petitionsContract).$context<PetitionsServerContext>()

const execute = async <T>(operation: () => Promise<T>): Promise<T> => {
  try {
    return await operation()
  } catch (error) {
    if (!(error instanceof PetitionsUseCaseError)) throw error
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

export const petitionsRouter = os.router({
  public: {
    activeCategories: os.public.activeCategories.handler(({ context }) =>
      execute(() => createPetitionsUseCases(context).public.activeCategories()),
    ),
    overview: os.public.overview.handler(({ context }) =>
      execute(() => createPetitionsUseCases(context).public.overview()),
    ),
    list: os.public.list.handler(({ context, input }) =>
      execute(() => createPetitionsUseCases(context).public.list(input)),
    ),
    get: os.public.get.handler(({ context, input }) =>
      execute(() => createPetitionsUseCases(context).public.get(input.id)),
    ),
    rules: os.public.rules.handler(({ context }) =>
      execute(() => createPetitionsUseCases(context).public.rules()),
    ),
    download: os.public.download.handler(({ context, input }) =>
      execute(() =>
        createPetitionsUseCases(context).public.download(input.relationId),
      ),
    ),
  },
  member: {
    listMine: os.member.listMine.handler(({ context, input }) =>
      execute(() => createPetitionsUseCases(context).member.listMine(input)),
    ),
    listSigned: os.member.listSigned.handler(({ context, input }) =>
      execute(() => createPetitionsUseCases(context).member.listSigned(input)),
    ),
    getMine: os.member.getMine.handler(({ context, input }) =>
      execute(() => createPetitionsUseCases(context).member.getMine(input.id)),
    ),
    createMine: os.member.createMine.handler(({ context, input }) =>
      execute(() => createPetitionsUseCases(context).member.createMine(input)),
    ),
    signatureState: os.member.signatureState.handler(({ context, input }) =>
      execute(() =>
        createPetitionsUseCases(context).member.signatureState(
          input.petitionId,
        ),
      ),
    ),
    sign: os.member.sign.handler(({ context, input }) =>
      execute(() =>
        createPetitionsUseCases(context).member.sign(
          input.petitionId,
          input.consentVersion,
        ),
      ),
    ),
    downloadMine: os.member.downloadMine.handler(({ context, input }) =>
      execute(() =>
        createPetitionsUseCases(context).member.downloadMine(input.relationId),
      ),
    ),
  },
  admin: {
    references: os.admin.references.handler(({ context }) =>
      execute(() => createPetitionsUseCases(context).admin.references()),
    ),
    list: os.admin.list.handler(({ context, input }) =>
      execute(() => createPetitionsUseCases(context).admin.list(input)),
    ),
    get: os.admin.get.handler(({ context, input }) =>
      execute(() => createPetitionsUseCases(context).admin.get(input.id)),
    ),
    createForMember: os.admin.createForMember.handler(({ context, input }) =>
      execute(() =>
        createPetitionsUseCases(context).admin.createForMember(input),
      ),
    ),
    updateContent: os.admin.updateContent.handler(({ context, input }) =>
      execute(() =>
        createPetitionsUseCases(context).admin.updateContent(input),
      ),
    ),
    publish: os.admin.publish.handler(({ context, input }) =>
      execute(() => createPetitionsUseCases(context).admin.publish(input)),
    ),
    reject: os.admin.reject.handler(({ context, input }) =>
      execute(() => createPetitionsUseCases(context).admin.reject(input)),
    ),
    completeCollection: os.admin.completeCollection.handler(
      ({ context, input }) =>
        execute(() =>
          createPetitionsUseCases(context).admin.completeCollection(input),
        ),
    ),
    answer: os.admin.answer.handler(({ context, input }) =>
      execute(() => createPetitionsUseCases(context).admin.answer(input)),
    ),
    download: os.admin.download.handler(({ context, input }) =>
      execute(() =>
        createPetitionsUseCases(context).admin.download(input.relationId),
      ),
    ),
    categories: {
      list: os.admin.categories.list.handler(({ context, input }) =>
        execute(() =>
          createPetitionsUseCases(context).admin.categories.list(
            input.includeInactive,
          ),
        ),
      ),
      create: os.admin.categories.create.handler(({ context, input }) =>
        execute(() =>
          createPetitionsUseCases(context).admin.categories.create(input),
        ),
      ),
      update: os.admin.categories.update.handler(({ context, input }) =>
        execute(() =>
          createPetitionsUseCases(context).admin.categories.update(input),
        ),
      ),
      deactivate: os.admin.categories.deactivate.handler(({ context, input }) =>
        execute(() =>
          createPetitionsUseCases(context).admin.categories.setActive(
            input,
            false,
          ),
        ),
      ),
      reactivate: os.admin.categories.reactivate.handler(({ context, input }) =>
        execute(() =>
          createPetitionsUseCases(context).admin.categories.setActive(
            input,
            true,
          ),
        ),
      ),
    },
    receptionPoints: {
      list: os.admin.receptionPoints.list.handler(({ context, input }) =>
        execute(() =>
          createPetitionsUseCases(context).admin.receptionPoints.list(
            input.includeInactive,
          ),
        ),
      ),
      create: os.admin.receptionPoints.create.handler(({ context, input }) =>
        execute(() =>
          createPetitionsUseCases(context).admin.receptionPoints.create(input),
        ),
      ),
      update: os.admin.receptionPoints.update.handler(({ context, input }) =>
        execute(() =>
          createPetitionsUseCases(context).admin.receptionPoints.update(input),
        ),
      ),
      deactivate: os.admin.receptionPoints.deactivate.handler(
        ({ context, input }) =>
          execute(() =>
            createPetitionsUseCases(context).admin.receptionPoints.setActive(
              input,
              false,
            ),
          ),
      ),
      reactivate: os.admin.receptionPoints.reactivate.handler(
        ({ context, input }) =>
          execute(() =>
            createPetitionsUseCases(context).admin.receptionPoints.setActive(
              input,
              true,
            ),
          ),
      ),
    },
    settings: {
      get: os.admin.settings.get.handler(({ context }) =>
        execute(() => createPetitionsUseCases(context).admin.settings.get()),
      ),
      update: os.admin.settings.update.handler(({ context, input }) =>
        execute(() =>
          createPetitionsUseCases(context).admin.settings.update(
            input.expectedRevision,
            input.data,
          ),
        ),
      ),
    },
    help: {
      get: os.admin.help.get.handler(({ context }) =>
        execute(() => createPetitionsUseCases(context).admin.help.get()),
      ),
      update: os.admin.help.update.handler(({ context, input }) =>
        execute(() =>
          createPetitionsUseCases(context).admin.help.update(
            input.expectedRevision,
            input.data,
          ),
        ),
      ),
    },
    signers: {
      list: os.admin.signers.list.handler(({ context, input }) =>
        execute(() =>
          createPetitionsUseCases(context).admin.signers.list(input),
        ),
      ),
      export: os.admin.signers.export.handler(({ context, input }) =>
        execute(() =>
          createPetitionsUseCases(context).admin.signers.export(
            input.petitionId,
            input.format,
          ),
        ),
      ),
    },
    statistics: os.admin.statistics.handler(({ context, input }) =>
      execute(() => createPetitionsUseCases(context).admin.statistics(input)),
    ),
    notifications: {
      list: os.admin.notifications.list.handler(({ context, input }) =>
        execute(() =>
          createPetitionsUseCases(context).admin.notifications.list(input),
        ),
      ),
      retry: os.admin.notifications.retry.handler(({ context, input }) =>
        execute(() =>
          createPetitionsUseCases(context).admin.notifications.retry(
            input.deliveryId,
          ),
        ),
      ),
    },
  },
})
