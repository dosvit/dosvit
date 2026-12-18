import { authorizationContract } from '@dosvit/contracts/authorization'
import { implement, ORPCError } from '@orpc/server'

import type { Context } from './context'

const os = implement(authorizationContract).$context<Context>()

const current = os.current.handler(({ context }) => {
  const actor = context.actor
  if (!actor) throw new ORPCError('UNAUTHORIZED')
  if (
    context.municipality.organizationId === null ||
    actor.organizationId !== context.municipality.organizationId
  ) {
    throw new ORPCError('FORBIDDEN')
  }

  return {
    organizationId: actor.organizationId,
    profiles: {
      citizen: actor.scopes.includes('member-profile:self'),
      staff: actor.scopes.includes('staff-profile:self'),
      platformOperator:
        actor.authorizationKind === 'platform' &&
        actor.scopes.includes('platform:operate'),
    },
    scopes: [...new Set(actor.scopes)].sort(),
  }
})

export const authorizationRouter = os.router({ current })
