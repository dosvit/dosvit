import {
  type StoredObjectOwnerFeature,
  storedObjectsContract,
} from '@dosvit/contracts/stored-objects'
import { implement, ORPCError } from '@orpc/server'

import type { Context } from './context'

const os = implement(storedObjectsContract).$context<Context>()

const writePermissionByFeature = {
  appeals: 'appeals:submit',
  broadcasts: 'broadcasts:write',
  calendar: 'calendar:write',
  'community-structure': 'community-structure:write',
  documents: 'documents:write',
  'economic-profile': 'economic-profile:write',
  'enterprises-registry': 'enterprises-registry:write',
  landing: 'landing:write',
  'invest-projects': 'invest-projects:write',
  jobs: 'jobs:applications',
  'municipality-profile': 'municipality-profile:write',
  news: 'news:write',
  'open-budget': 'open-budget:configure',
  petitions: 'petitions:submit',
  'public-discussions': 'public-discussions:write',
  services: 'services:write',
  'static-pages': 'static-pages:write',
  survey: 'survey:write',
} as const satisfies Record<StoredObjectOwnerFeature, string>

const upload = os.upload.handler(async ({ context, input }) => {
  if (!context.actor) {
    throw new ORPCError('UNAUTHORIZED')
  }
  if (!context.municipality.enabledFeatureKeys.includes(input.ownerFeature)) {
    throw new ORPCError('NOT_FOUND', {
      message: 'The owning feature is not enabled for this municipality.',
    })
  }
  const permission = writePermissionByFeature[input.ownerFeature]
  const belongsToMunicipality =
    context.municipality.organizationId !== null &&
    context.actor.organizationId === context.municipality.organizationId
  if (!belongsToMunicipality || !context.actor.scopes.includes(permission)) {
    throw new ORPCError('FORBIDDEN', {
      message: `Permission ${permission} is required.`,
    })
  }
  if (!context.storedObjectUploader) {
    throw new ORPCError('UPLOAD_FAILED', {
      message: 'Object storage is not configured.',
    })
  }

  try {
    return await context.storedObjectUploader.upload(
      input.ownerFeature,
      input.file,
      context.now,
    )
  } catch {
    throw new ORPCError('UPLOAD_FAILED', {
      message: 'The private original could not be stored.',
    })
  }
})

export const storedObjectsRouter = os.router({ upload })
