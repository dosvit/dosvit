import { municipalityProfileContract } from '@dosvit/contracts/municipality-profile'
import { implement, ORPCError } from '@orpc/server'

import { municipalityProfileFeatureDefinition } from '../definition'
import type { MunicipalityProfileServerContext } from './context'
import type { MunicipalityProfileMutation } from './repository'

const os = implement(
  municipalityProfileContract,
).$context<MunicipalityProfileServerContext>()
const feedbackDownloadLifetimeSeconds = 15 * 60

const assertFeatureEnabled = (
  context: MunicipalityProfileServerContext,
): void => {
  if (
    context.municipality.enabledFeatureKeys.includes(
      municipalityProfileFeatureDefinition.key,
    )
  ) {
    return
  }
  throw new ORPCError('NOT_FOUND', {
    message: 'Municipality profile was not found.',
  })
}

const assertPermission = (
  context: MunicipalityProfileServerContext,
  permission: string,
): void => {
  if (!context.actor) throw new ORPCError('UNAUTHORIZED')
  const belongsToSelectedMunicipality =
    context.municipality.organizationId !== null &&
    context.actor.organizationId === context.municipality.organizationId
  if (
    !belongsToSelectedMunicipality ||
    !context.actor.scopes.includes(permission)
  ) {
    throw new ORPCError('FORBIDDEN', {
      message: `Permission ${permission} is required.`,
    })
  }
}

const createMutation = (
  context: MunicipalityProfileServerContext,
): MunicipalityProfileMutation => {
  if (!context.actor) throw new ORPCError('UNAUTHORIZED')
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

const getMunicipalityProfile = os.get.handler(async ({ context }) => {
  assertFeatureEnabled(context)
  const [profile, chief] = await Promise.all([
    context.municipalityProfileRepository.get(),
    context.municipalityHeadReader.getCurrent(context.now),
  ])
  if (!profile) {
    throw new ORPCError('NOT_FOUND', {
      message: 'Municipality profile was not found.',
    })
  }
  return { ...profile, chief }
})

const updateMunicipalityProfile = os.update.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      municipalityProfileFeatureDefinition.permissions.profileWrite,
    )
    const [profile, chief] = await Promise.all([
      context.municipalityProfileRepository.update(
        input,
        createMutation(context),
      ),
      context.municipalityHeadReader.getCurrent(context.now),
    ])
    if (!profile) {
      throw new ORPCError('NOT_FOUND', {
        message: 'Municipality profile was not found.',
      })
    }
    return { ...profile, chief }
  },
)

const assertFeedbackEnabled = async (
  context: MunicipalityProfileServerContext,
): Promise<void> => {
  const profile = await context.municipalityProfileRepository.get()
  if (profile?.contactsEnabled) return
  throw new ORPCError('NOT_FOUND', {
    message: 'Municipality feedback is not enabled.',
  })
}

const uploadFeedbackAttachment = os.feedback.upload.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    await assertFeedbackEnabled(context)
    if (!context.municipalityFeedbackUploader) {
      throw new ORPCError('UPLOAD_FAILED', {
        message: 'Object storage is not configured.',
      })
    }
    try {
      return await context.municipalityFeedbackUploader.upload(
        input.file,
        context.now,
      )
    } catch {
      throw new ORPCError('UPLOAD_FAILED', {
        message: 'The feedback attachment could not be stored.',
      })
    }
  },
)

const submitFeedback = os.feedback.submit.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    await assertFeedbackEnabled(context)
    const result = await context.municipalityProfileRepository.submitFeedback(
      input,
      { requestId: context.requestId, occurredAt: context.now },
    )
    if (result.kind === 'submitted') return result.receipt
    throw new ORPCError('CONFLICT', {
      message:
        'One or more attachments are unavailable or already belong to another submission.',
    })
  },
)

const listFeedback = os.feedback.admin.list.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      municipalityProfileFeatureDefinition.permissions.feedbackRead,
    )
    return context.municipalityProfileRepository.listFeedback(input)
  },
)

const getFeedback = os.feedback.admin.get.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      municipalityProfileFeatureDefinition.permissions.feedbackRead,
    )
    const feedback = await context.municipalityProfileRepository.findFeedback(
      input.id,
    )
    if (feedback) return feedback
    throw new ORPCError('NOT_FOUND', { message: 'Feedback was not found.' })
  },
)

const updateFeedback = os.feedback.admin.update.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      municipalityProfileFeatureDefinition.permissions.feedbackManage,
    )
    const result = await context.municipalityProfileRepository.updateFeedback(
      input,
      createMutation(context),
    )
    if (result.kind === 'saved') return result.feedback
    throw new ORPCError('NOT_FOUND', { message: 'Feedback was not found.' })
  },
)

const downloadFeedbackAttachment = os.feedback.admin.download.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(
      context,
      municipalityProfileFeatureDefinition.permissions.feedbackRead,
    )
    const attachment =
      await context.municipalityProfileRepository.findFeedbackAttachment(
        input.id,
      )
    if (!attachment) {
      throw new ORPCError('NOT_FOUND', {
        message: 'Feedback attachment was not found.',
      })
    }
    if (!context.municipalityFeedbackDownloadSigner) {
      throw new ORPCError('SERVICE_UNAVAILABLE', {
        message: 'Feedback attachment storage is not configured.',
      })
    }
    try {
      const url =
        await context.municipalityFeedbackDownloadSigner.createDownloadUrl(
          attachment,
          feedbackDownloadLifetimeSeconds,
        )
      return {
        url,
        originalName: attachment.originalName,
        mediaType: attachment.mediaType,
        sizeBytes: attachment.sizeBytes,
        expiresAt: new Date(
          context.now.getTime() + feedbackDownloadLifetimeSeconds * 1_000,
        ).toISOString(),
      }
    } catch {
      throw new ORPCError('SERVICE_UNAVAILABLE', {
        message: 'Feedback attachment is temporarily unavailable.',
      })
    }
  },
)

export const municipalityProfileRouter = os.router({
  get: getMunicipalityProfile,
  update: updateMunicipalityProfile,
  feedback: {
    upload: uploadFeedbackAttachment,
    submit: submitFeedback,
    admin: {
      list: listFeedback,
      get: getFeedback,
      update: updateFeedback,
      download: downloadFeedbackAttachment,
    },
  },
})
