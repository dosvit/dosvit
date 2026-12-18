import type {
  MunicipalityHead,
  MunicipalityProfileRecord,
} from '@dosvit/contracts/municipality-profile'
import { emptyMunicipalityFeedbackCommentDocument } from '@dosvit/contracts/municipality-profile'
import type { TiptapDocument } from '@dosvit/contracts/rich-text'
import { normalizeDeterministicTestObjectIdentity } from '@dosvit/stored-objects/test-fixture-content'

import type {
  MunicipalityFeedbackRecord,
  MunicipalityFeedbackStoredObject,
  MunicipalityProfileRepositorySeed,
} from './repository'

type FixtureConfiguration = {
  readonly prefix: string
  readonly token: string
  readonly headId: string
  readonly scenario: 'rich' | 'sparse' | 'disabled-retained'
}

const fixtureConfiguration = {
  '00000000-0000-4000-8000-000000000001': {
    prefix: '47000000',
    token: 'hromada',
    headId: '21000000-0000-4000-8000-000000000001',
    scenario: 'rich',
  },
  '00000000-0000-4000-8000-000000000101': {
    prefix: '48000000',
    token: 'veselka',
    headId: '22000000-0000-4000-8000-000000000001',
    scenario: 'sparse',
  },
  '00000000-0000-4000-8000-000000000201': {
    prefix: '49000000',
    token: 'obrii',
    headId: '23000000-0000-4000-8000-000000000001',
    scenario: 'disabled-retained',
  },
} as const satisfies Readonly<Record<string, FixtureConfiguration>>

export type MunicipalityProfileTestFixture =
  MunicipalityProfileRepositorySeed & {
    readonly profile: MunicipalityProfileRecord
    readonly head: MunicipalityHead
    readonly feedback: readonly MunicipalityFeedbackRecord[]
    readonly storedObjects: readonly MunicipalityFeedbackStoredObject[]
    readonly scenario: FixtureConfiguration['scenario']
  }

const fixtureId = (configuration: FixtureConfiguration, suffix: number) =>
  `${configuration.prefix}-0000-4000-8000-${String(suffix).padStart(12, '0')}`

const staffCommentDocument = (text?: string): TiptapDocument =>
  text
    ? {
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
      }
    : structuredClone(emptyMunicipalityFeedbackCommentDocument)

/** Repeatable fictional contacts and feedback for all local fleet scenarios. */
export const createMunicipalityProfileTestFixture = (
  municipalityId: string,
  municipalityName: string,
  shortName: string,
  seededAt: Date,
): MunicipalityProfileTestFixture => {
  const configuration =
    fixtureConfiguration[municipalityId as keyof typeof fixtureConfiguration]
  if (!configuration) {
    throw new Error(
      `No Municipality Profile fixture is defined for ${municipalityId}`,
    )
  }
  const id = (suffix: number): string => fixtureId(configuration, suffix)
  const timestamp = seededAt.toISOString()
  const contactsEnabled = configuration.scenario !== 'disabled-retained'
  const rich = configuration.scenario === 'rich'
  const headPhotoIdentity = normalizeDeterministicTestObjectIdentity({
    objectId: id(401),
    ownerFeature: 'municipality-profile',
    originalName: 'holova-vyhadanoi-hromady.jpg',
    mediaType: 'image/jpeg',
    sizeBytes: 6_000,
  })
  const brandingIdentity = normalizeDeterministicTestObjectIdentity({
    objectId: id(202),
    ownerFeature: 'municipality-profile',
    originalName: `vyhadana-heraldyka-${configuration.token}.png`,
    mediaType: 'image/png',
    sizeBytes: 20_000,
  })

  const profile: MunicipalityProfileRecord = {
    municipalityId,
    name: municipalityName,
    shortName,
    description: `Повністю вигаданий профіль громади «${shortName}» для повторюваних тестів.`,
    email: `${configuration.token}@example.test`,
    phone: '+380 00 000 00 00',
    addressLine: 'вул. Прикладна, 1, неіснуючий населений пункт',
    latitude: 0,
    longitude: 0,
    regionName: 'Неіснуюча область (тестові дані)',
    administrativeCenterName: `Вигаданий центр · ${shortName}`,
    edrpou: rich ? '00000000' : null,
    koatuu: rich ? '0000000000' : null,
    contactsTitle: rich ? 'Вигаданої тестової громади' : shortName,
    contactsEnabled,
    hotlineDescription: rich
      ? 'Гаряча лінія працює лише для автоматизованих тестів.'
      : null,
    hotlineContacts: contactsEnabled
      ? [
          {
            id: id(1),
            phone: '+380 00 000 30 01',
            comment: rich ? 'Загальні тестові питання' : null,
            sortOrder: 10,
          },
          ...(rich
            ? [
                {
                  id: id(2),
                  phone: '+380 00 000 30 02',
                  comment: 'Аварійна тестова лінія',
                  sortOrder: 20,
                },
              ]
            : []),
        ]
      : [],
    officeHours: contactsEnabled
      ? [
          {
            id: id(11),
            days: 'Понеділок — четвер',
            workHours: '08:00–17:00',
            breakHours: '12:00–12:45',
            sortOrder: 10,
          },
          ...(rich
            ? [
                {
                  id: id(12),
                  days: 'П’ятниця',
                  workHours: '08:00–15:45',
                  breakHours: null,
                  sortOrder: 20,
                },
              ]
            : []),
        ]
      : [],
    socialLinks: {
      facebook: rich ? 'https://facebook.example.test/test-hromada' : null,
      twitter: rich ? 'https://x.example.test/test-hromada' : null,
      youtube: rich ? 'https://youtube.example.test/@test-hromada' : null,
      instagram: rich ? 'https://instagram.example.test/test-hromada' : null,
    },
    createdAt: timestamp,
    updatedAt: timestamp,
  }

  const head: MunicipalityHead = {
    id: configuration.headId,
    slug: 'holova-vyhadanoi-hromady',
    name: 'Прикладенко Олена Тестівна',
    position: `Голова — ${municipalityName}`,
    photo: rich
      ? {
          id: headPhotoIdentity.objectId,
          originalName: headPhotoIdentity.originalName,
          mediaType: headPhotoIdentity.mediaType,
          sizeBytes: headPhotoIdentity.sizeBytes,
          imageUrl: 'https://media.example.test/holova.webp',
        }
      : null,
  }

  const storedObject: MunicipalityFeedbackStoredObject = {
    id: id(201),
    ownerFeature: 'municipality-profile',
    originalName: 'vyhadane-zvernennia.pdf',
    mediaType: 'application/pdf',
    sizeBytes: 1_024,
    objectKey: `originals/${municipalityId}/municipality-profile/${id(201)}.pdf`,
    state: 'ready',
  }
  const brandingObject: MunicipalityFeedbackStoredObject = {
    id: brandingIdentity.objectId,
    ownerFeature: brandingIdentity.ownerFeature,
    originalName: brandingIdentity.originalName,
    mediaType: brandingIdentity.mediaType,
    sizeBytes: brandingIdentity.sizeBytes,
    objectKey: `originals/${municipalityId}/municipality-profile/${brandingIdentity.objectId}.png`,
    state: 'ready',
  }
  const attachment = {
    id: id(301),
    objectId: storedObject.id,
    originalName: storedObject.originalName,
    mediaType: storedObject.mediaType,
    sizeBytes: storedObject.sizeBytes,
    sortOrder: 0,
  }
  const seededFeedback: MunicipalityFeedbackRecord[] = rich
    ? [
        {
          id: id(101),
          name: 'Тестова Мешканка',
          email: 'resident@example.test',
          subject: 'Нове вигадане звернення',
          message:
            'Це тестове повідомлення не належить реальній людині чи громаді.',
          status: 'new',
          staffComment: staffCommentDocument(),
          attachments: [attachment],
          attachmentDescriptors: [
            { ...attachment, objectKey: storedObject.objectKey },
          ],
          submissionRequestId: 'municipality-feedback-seed-new',
          submittedAt: timestamp,
          updatedAt: timestamp,
        },
        {
          id: id(102),
          name: 'Вигаданий Заявник',
          email: 'processed@example.test',
          subject: 'Опрацьоване тестове звернення',
          message: 'Повідомлення для перевірки фільтра опрацьованих звернень.',
          status: 'processed',
          staffComment: staffCommentDocument(
            'Опрацьовано у повторюваному тестовому сценарії.',
          ),
          attachments: [],
          attachmentDescriptors: [],
          submissionRequestId: 'municipality-feedback-seed-processed',
          submittedAt: new Date(seededAt.getTime() - 86_400_000).toISOString(),
          updatedAt: timestamp,
        },
      ]
    : []

  return {
    profile,
    head,
    feedback: seededFeedback,
    storedObjects: rich ? [storedObject, brandingObject] : [brandingObject],
    scenario: configuration.scenario,
  }
}
