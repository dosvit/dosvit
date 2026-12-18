import type { PetitionLifecycle } from '@dosvit/contracts/petitions'
import {
  maximumStoredObjectUploadBytes,
  storedObjectUploadMediaTypes,
} from '@dosvit/contracts/stored-objects'

import type {
  PetitionMemberProfile,
  PetitionRecord,
  PetitionSettingsRecord,
  PetitionSignatureState,
  PetitionStoredObjectRecord,
} from './model'

const kyivFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Kyiv',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})

const localParts = (instant: Date) => {
  const values = Object.fromEntries(
    kyivFormatter
      .formatToParts(instant)
      .filter(({ type }) => type !== 'literal')
      .map(({ type, value }) => [type, Number(value)]),
  )
  const year = values.year
  const month = values.month
  const day = values.day
  const hour = values.hour
  const minute = values.minute
  const second = values.second
  if (
    year === undefined ||
    month === undefined ||
    day === undefined ||
    hour === undefined ||
    minute === undefined ||
    second === undefined
  ) {
    throw new Error('Europe/Kyiv calendar parts are unavailable.')
  }
  return { year, month, day, hour, minute, second }
}

/** Adds municipality calendar days while retaining the Europe/Kyiv wall time. */
export const addKyivCalendarDays = (instant: Date, days: number): Date => {
  const source = localParts(instant)
  const desiredWallTime = Date.UTC(
    source.year,
    source.month - 1,
    source.day + days,
    source.hour,
    source.minute,
    source.second,
    instant.getUTCMilliseconds(),
  )
  let candidate = desiredWallTime

  // Offset lookup must use the destination date because Ukraine observes DST.
  for (let iteration = 0; iteration < 4; iteration += 1) {
    const observed = localParts(new Date(candidate))
    const observedWallTime = Date.UTC(
      observed.year,
      observed.month - 1,
      observed.day,
      observed.hour,
      observed.minute,
      observed.second,
      instant.getUTCMilliseconds(),
    )
    const correction = desiredWallTime - observedWallTime
    candidate += correction
    if (correction === 0) break
  }
  return new Date(candidate)
}

export const isPublicPetitionLifecycle = (
  lifecycle: PetitionLifecycle,
): lifecycle is Exclude<PetitionLifecycle, 'pending-moderation' | 'rejected'> =>
  lifecycle === 'collecting' ||
  lifecycle === 'insufficient-support' ||
  lifecycle === 'awaiting-response' ||
  lifecycle === 'answered'

export const memberProfileEligible = (
  profile: PetitionMemberProfile | undefined,
  settings: PetitionSettingsRecord,
): boolean => {
  if (!profile) return false
  const requirements = settings.profileRequirements
  const hasRegistration = profile.registrationAddress !== null
  const hasLiving = profile.livingAddress !== null
  const addressEligible =
    requirements.addressMode === 'none' ||
    (requirements.addressMode === 'registration' && hasRegistration) ||
    (requirements.addressMode === 'living' && hasLiving) ||
    (requirements.addressMode === 'either' && (hasRegistration || hasLiving)) ||
    (requirements.addressMode === 'both' && hasRegistration && hasLiving)
  if (!addressEligible) return false
  if (requirements.requireBirthDate && profile.birthDate === null) return false
  if (requirements.requirePhone && profile.actor.phone === null) return false
  if (requirements.requireEmail && profile.actor.email === null) return false
  return true
}

export const signatureStateFor = (input: {
  readonly petition: PetitionRecord
  readonly actorId: string
  readonly profile: PetitionMemberProfile | undefined
  readonly settings: PetitionSettingsRecord
  readonly now: Date
}): PetitionSignatureState => {
  const { petition, actorId, profile, settings, now } = input
  const existing = petition.votes.find((vote) => vote.actor.actorId === actorId)
  if (existing) {
    return {
      petitionId: petition.id,
      canSign: false,
      signedAt: existing.signedAt,
      reason: 'already-signed',
    }
  }
  if (
    settings.profileRequirements.prohibitAuthorSignature &&
    petition.author.actorId === actorId
  ) {
    return {
      petitionId: petition.id,
      canSign: false,
      signedAt: null,
      reason: 'author',
    }
  }
  const publishedAt = petition.publishedAt
  const deadlineAt = petition.signatureDeadlineAt
  if (
    petition.lifecycle !== 'collecting' ||
    publishedAt === null ||
    deadlineAt === null ||
    now.getTime() < Date.parse(publishedAt)
  ) {
    return {
      petitionId: petition.id,
      canSign: false,
      signedAt: null,
      reason: 'not-collecting',
    }
  }
  if (now.getTime() >= Date.parse(deadlineAt)) {
    return {
      petitionId: petition.id,
      canSign: false,
      signedAt: null,
      reason: 'deadline-passed',
    }
  }
  if (!memberProfileEligible(profile, settings)) {
    return {
      petitionId: petition.id,
      canSign: false,
      signedAt: null,
      reason: 'ineligible',
    }
  }
  return {
    petitionId: petition.id,
    canSign: true,
    signedAt: null,
    reason: 'available',
  }
}

export type PetitionFileRole = 'cover' | 'gallery' | 'document' | 'response'

const supportedMediaTypes = new Set<string>(storedObjectUploadMediaTypes)
const supportedImageMediaTypes = new Set<string>([
  'image/avif',
  'image/gif',
  'image/jpeg',
  'image/png',
  'image/webp',
])

export const objectValidForRole = (
  object: PetitionStoredObjectRecord | undefined,
  municipalityId: string,
  role: PetitionFileRole,
): object is PetitionStoredObjectRecord => {
  if (!object) return false
  if (
    object.municipalityId !== municipalityId ||
    object.ownerFeature !== 'petitions' ||
    object.state !== 'ready' ||
    object.byteSize <= 0 ||
    object.byteSize > maximumStoredObjectUploadBytes ||
    !supportedMediaTypes.has(object.mediaType)
  ) {
    return false
  }
  if (role === 'cover' || role === 'gallery') {
    return supportedImageMediaTypes.has(object.mediaType)
  }
  return true
}
