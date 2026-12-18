import { contract } from '@dosvit/contracts'
import { implement, ORPCError } from '@orpc/server'

import type { StaffProfileServerContext } from './context'

export const staffProfileSelfScope = 'staff-profile:self'

const os = implement(
  contract.staffProfile,
).$context<StaffProfileServerContext>()

const requireStaffActor = (context: StaffProfileServerContext) => {
  const actor = context.actor
  if (!actor) throw new ORPCError('UNAUTHORIZED')
  if (
    context.municipality.organizationId === null ||
    actor.organizationId !== context.municipality.organizationId ||
    !actor.scopes.includes(staffProfileSelfScope)
  ) {
    throw new ORPCError('FORBIDDEN', {
      message: 'Municipality staff access is required.',
    })
  }
  return actor
}

const mutationFor = (
  context: StaffProfileServerContext,
  actor: NonNullable<StaffProfileServerContext['actor']>,
) => ({
  actor: {
    id: actor.actorId,
    municipalityId: context.municipality.id,
    subject: actor.subject,
    organizationId: actor.organizationId,
    displayName: actor.displayName,
  },
  requestId: context.requestId,
  occurredAt: context.now,
})

export const staffProfileRouter = os.router({
  me: {
    get: os.me.get.handler(({ context }) => {
      const actor = requireStaffActor(context)
      return context.staffProfileRepository.ensureForActor(
        actor.actorId,
        mutationFor(context, actor),
      )
    }),
    update: os.me.update.handler(async ({ context, input }) => {
      const actor = requireStaffActor(context)
      const result = await context.staffProfileRepository.updateForActor(
        actor.actorId,
        input,
        mutationFor(context, actor),
      )
      if (result.kind === 'conflict') {
        throw new ORPCError('CONFLICT', {
          message: 'The staff profile was changed elsewhere.',
        })
      }
      if (result.kind === 'not-found') {
        throw new ORPCError('FORBIDDEN', {
          message: 'Municipality staff access is required.',
        })
      }
      return result.profile
    }),
  },
})
