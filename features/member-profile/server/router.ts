import { contract } from '@dosvit/contracts'
import { implement, ORPCError } from '@orpc/server'

import type { MemberProfileServerContext } from './context'

export const memberProfileSelfScope = 'member-profile:self'
export const memberProfileAdminReadScope = 'member-profile:read-admin'

const os = implement(
  contract.memberProfile,
).$context<MemberProfileServerContext>()

const requireActor = (context: MemberProfileServerContext, scope: string) => {
  const actor = context.actor
  if (!actor) throw new ORPCError('UNAUTHORIZED')
  if (
    context.municipality.organizationId === null ||
    actor.organizationId !== context.municipality.organizationId ||
    !actor.scopes.includes(scope)
  ) {
    throw new ORPCError('FORBIDDEN', {
      message: 'Municipality organization access is required.',
    })
  }
  return actor
}

export const memberProfileRouter = os.router({
  me: {
    get: os.me.get.handler(async ({ context }) => {
      const actor = requireActor(context, memberProfileSelfScope)
      return context.memberProfileRepository.ensureForActor(actor.actorId, {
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
    }),
    update: os.me.update.handler(async ({ context, input }) => {
      const actor = requireActor(context, memberProfileSelfScope)
      const result = await context.memberProfileRepository.updateForActor(
        actor.actorId,
        input,
        {
          actor: {
            id: actor.actorId,
            municipalityId: context.municipality.id,
            subject: actor.subject,
            organizationId: actor.organizationId,
            displayName: actor.displayName,
          },
          requestId: context.requestId,
          occurredAt: context.now,
        },
      )
      if (result.kind === 'conflict') {
        throw new ORPCError('CONFLICT', {
          message: 'The member profile was changed elsewhere.',
        })
      }
      if (result.kind === 'not-found') {
        throw new ORPCError('FORBIDDEN', {
          message: 'Municipality organization access is required.',
        })
      }
      return result.profile
    }),
  },
  admin: {
    search: os.admin.search.handler(({ context, input }) => {
      requireActor(context, memberProfileAdminReadScope)
      return context.memberProfileRepository.search(input)
    }),
  },
})
