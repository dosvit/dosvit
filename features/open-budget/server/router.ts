import { openBudgetContract } from '@dosvit/contracts/open-budget'
import { implement, ORPCError } from '@orpc/server'

import { openBudgetFeatureDefinition } from '../definition'
import type { OpenBudgetServerContext } from './context'
import type { OpenBudgetMutation } from './model'

const os = implement(openBudgetContract).$context<OpenBudgetServerContext>()
const publicDownloadLifetimeSeconds = 15 * 60

const assertFeatureEnabled = (context: OpenBudgetServerContext): void => {
  if (
    !context.municipality.enabledFeatureKeys.includes(
      openBudgetFeatureDefinition.key,
    )
  ) {
    throw new ORPCError('NOT_FOUND', {
      message: 'Open Budget is unavailable.',
    })
  }
}

const assertPermission = (
  context: OpenBudgetServerContext,
  permission: string,
): void => {
  if (!context.actor) {
    throw new ORPCError('UNAUTHORIZED')
  }
  const belongsToMunicipality =
    context.municipality.organizationId !== null &&
    context.actor.organizationId === context.municipality.organizationId
  if (!belongsToMunicipality || !context.actor.scopes.includes(permission)) {
    throw new ORPCError('FORBIDDEN', {
      message: `Permission ${permission} is required.`,
    })
  }
}

const mutationContext = (
  context: OpenBudgetServerContext,
): OpenBudgetMutation => {
  if (!context.actor) {
    throw new ORPCError('UNAUTHORIZED')
  }
  return {
    actor: {
      id: context.actor.actorId,
      municipalityId: context.municipality.id,
      subject: context.actor.subject,
      organizationId: context.actor.organizationId,
      displayName: context.actor.displayName,
    },
    requestId: context.requestId,
    occurredAt: context.now,
  }
}

const unwrapMutation = <Value>(
  result:
    | { readonly kind: 'saved'; readonly value: Value }
    | { readonly kind: 'revision-conflict' }
    | { readonly kind: 'invalid-attachment' }
    | { readonly kind: 'not-found' },
): Value => {
  if (result.kind === 'revision-conflict') {
    throw new ORPCError('CONFLICT', {
      message: 'Open Budget data changed concurrently.',
    })
  }
  if (result.kind === 'not-found') {
    throw new ORPCError('NOT_FOUND', {
      message: 'Open Budget period was not found.',
    })
  }
  if (result.kind === 'invalid-attachment') {
    throw new ORPCError('CONFLICT', {
      message:
        'Every Open Budget attachment must be a ready object owned by this feature.',
    })
  }
  return result.value
}

export const openBudgetRouter = os.router({
  public: {
    page: os.public.page.handler(async ({ context, input }) => {
      assertFeatureEnabled(context)
      return context.openBudgetRepository.publicPage(input)
    }),
    downloadAttachment: os.public.downloadAttachment.handler(
      async ({ context, input }) => {
        assertFeatureEnabled(context)
        const attachment =
          await context.openBudgetRepository.findPublicAttachmentForDownload(
            input,
          )
        if (!attachment) {
          throw new ORPCError('NOT_FOUND', {
            message: 'The Open Budget attachment was not found.',
          })
        }
        if (!context.openBudgetDownloadSigner) {
          throw new ORPCError('SERVICE_UNAVAILABLE', {
            message: 'Open Budget storage is not configured.',
          })
        }
        try {
          return {
            url: await context.openBudgetDownloadSigner.createDownloadUrl(
              attachment,
              publicDownloadLifetimeSeconds,
            ),
            originalName: attachment.originalName,
            mediaType: attachment.mediaType,
            sizeBytes: attachment.sizeBytes,
            expiresAt: new Date(
              context.now.getTime() + publicDownloadLifetimeSeconds * 1_000,
            ).toISOString(),
          }
        } catch {
          throw new ORPCError('SERVICE_UNAVAILABLE', {
            message: 'The Open Budget attachment is temporarily unavailable.',
          })
        }
      },
    ),
  },
  admin: {
    overview: os.admin.overview.handler(async ({ context }) => {
      assertFeatureEnabled(context)
      assertPermission(
        context,
        openBudgetFeatureDefinition.permissions.readAdmin,
      )
      return context.openBudgetRepository.adminOverview()
    }),
    updateSettings: os.admin.updateSettings.handler(
      async ({ context, input }) => {
        assertFeatureEnabled(context)
        assertPermission(
          context,
          openBudgetFeatureDefinition.permissions.configure,
        )
        return unwrapMutation(
          await context.openBudgetRepository.updateSettings(
            input,
            mutationContext(context),
          ),
        )
      },
    ),
    replaceLocalPeriod: os.admin.replaceLocalPeriod.handler(
      async ({ context, input }) => {
        assertFeatureEnabled(context)
        assertPermission(
          context,
          openBudgetFeatureDefinition.permissions.manageData,
        )
        return unwrapMutation(
          await context.openBudgetRepository.replaceLocalPeriod(
            input,
            mutationContext(context),
          ),
        )
      },
    ),
    deleteLocalPeriod: os.admin.deleteLocalPeriod.handler(
      async ({ context, input }) => {
        assertFeatureEnabled(context)
        assertPermission(
          context,
          openBudgetFeatureDefinition.permissions.manageData,
        )
        return unwrapMutation(
          await context.openBudgetRepository.deleteLocalPeriod(
            input,
            mutationContext(context),
          ),
        )
      },
    ),
    requestOfficialSync: os.admin.requestOfficialSync.handler(
      async ({ context }) => {
        assertFeatureEnabled(context)
        assertPermission(
          context,
          openBudgetFeatureDefinition.permissions.manageData,
        )
        if (!context.openBudgetSyncPublisher) {
          throw new ORPCError('SERVICE_UNAVAILABLE', {
            message: 'Open Budget synchronization is not configured.',
          })
        }
        await context.openBudgetSyncPublisher.requestOfficialSync({
          municipalityId: context.municipality.id,
          idempotencyKey: context.requestId,
        })
        return { queued: true as const }
      },
    ),
  },
})
