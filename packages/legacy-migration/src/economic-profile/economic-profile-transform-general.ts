import type {
  EconomicProfileDescriptionPayload,
  EconomicProfileGeneralPayload,
  EconomicProfileStrategyPayload,
} from '@dosvit/contracts/economic-profile'

import type { EconomicProfileSourceSection } from './economic-profile-source-schema'
import {
  type EconomicProfileTransformContext,
  legacyDecimal,
  optionalValue,
} from './economic-profile-transform-values'

const scalarOccurrence = (
  values: readonly { readonly value: string }[],
  index: number,
): number =>
  values.slice(0, index).filter(({ value }) => value === values[index]?.value)
    .length

type Section<Key extends EconomicProfileSourceSection['sectionKey']> = Extract<
  EconomicProfileSourceSection,
  { readonly sectionKey: Key }
>

const hasAny = (value: object, keys: readonly string[]): boolean =>
  keys.some((key) => Object.hasOwn(value, key))

export const transformEconomicProfileGeneral = (
  section: Section<'general'>,
): EconomicProfileGeneralPayload => {
  const source = section.content
  if (!source) {
    return { kind: 'general' }
  }
  const areaKeys = [
    'agriculturalSquare',
    'livingSquare',
    'recreationalSquare',
    'forestsSquare',
    'aquaSquare',
  ] as const
  const countKeys = [
    'culturalInstitutionsNumber',
    'educationalInstitutionsNumber',
    'healthcareInstitutionsNumber',
  ] as const
  return {
    kind: 'general',
    ...optionalValue(source, 'foundationYear', 'foundationYear'),
    ...optionalValue(source, 'legalEntitiesNumber', 'legalEntitiesCount'),
    ...(hasAny(source, areaKeys)
      ? {
          areas: {
            ...optionalValue(
              source,
              'agriculturalSquare',
              'agriculturalSquareKilometres',
              legacyDecimal,
            ),
            ...optionalValue(
              source,
              'livingSquare',
              'residentialSquareKilometres',
              legacyDecimal,
            ),
            ...optionalValue(
              source,
              'recreationalSquare',
              'recreationalSquareKilometres',
              legacyDecimal,
            ),
            ...optionalValue(
              source,
              'forestsSquare',
              'forestSquareKilometres',
              legacyDecimal,
            ),
            ...optionalValue(
              source,
              'aquaSquare',
              'waterSquareKilometres',
              legacyDecimal,
            ),
          },
        }
      : {}),
    ...optionalValue(
      source,
      'distanceToRegionalCenter',
      'distanceToRegionalCentreKilometres',
      legacyDecimal,
    ),
    ...(hasAny(source, countKeys)
      ? {
          institutionCounts: {
            ...optionalValue(source, 'culturalInstitutionsNumber', 'cultural'),
            ...optionalValue(
              source,
              'educationalInstitutionsNumber',
              'educational',
            ),
            ...optionalValue(
              source,
              'healthcareInstitutionsNumber',
              'healthcare',
            ),
          },
        }
      : {}),
    ...optionalValue(source, 'entrepreneursNumber', 'entrepreneursCount'),
  } as EconomicProfileGeneralPayload
}

export const transformEconomicProfileDescription = (
  section: Section<'description'>,
  context: EconomicProfileTransformContext,
): EconomicProfileDescriptionPayload => {
  const source = section.content
  if (!source) {
    return {
      kind: 'description',
      traditions: [],
      timeline: [],
      brotherCities: [],
    }
  }
  const rootIdentity = {
    entityType: 'GeneralTranslation',
    legacyId: source.translationId,
  }
  return {
    kind: 'description',
    ...optionalValue(source, 'historicBrief', 'history', (value) =>
      context.richText({
        ...rootIdentity,
        path: 'historicBrief',
        value,
      }),
    ),
    traditions: source.traditions.map((item, index) => ({
      id: context.scalarItemId(
        source.translationId,
        'traditions',
        item.value,
        scalarOccurrence(source.traditions, index),
      ),
      position: item.position,
      value: item.value,
    })),
    ...optionalValue(source, 'locationDescription', 'location', (value) =>
      context.richText({
        ...rootIdentity,
        path: 'locationDescription',
        value,
      }),
    ),
    ...optionalValue(
      source,
      'regionalMeaning',
      'regionalSignificance',
      (value) =>
        context.richText({
          ...rootIdentity,
          path: 'regionalMeaning',
          value,
        }),
    ),
    timeline: source.historyTimeline.map((item) => ({
      id: context.itemId('HistoryTimelineEntry', item.id),
      position: item.position,
      dateText: item.date,
      ...optionalValue(item, 'excerpt', 'excerpt', (value) =>
        context.richText({
          entityType: 'HistoryTimelineEntryTranslation',
          legacyId: item.translationId,
          path: 'excerpt',
          value,
        }),
      ),
      ...optionalValue(item, 'body', 'body', (value) =>
        context.richText({
          entityType: 'HistoryTimelineEntryTranslation',
          legacyId: item.translationId,
          path: 'body',
          value,
        }),
      ),
      imageAssetIds: item.images.map((image) =>
        context.assetId(
          'description',
          item.id,
          'timeline-image',
          image.fileId,
          image.position,
        ),
      ) as string[],
    })),
    brotherCities: source.brotherCities.map((item) => ({
      id: context.itemId('BrotherCity', item.id),
      position: item.position,
      ...optionalValue(item, 'title', 'title'),
      ...optionalValue(item, 'country', 'country'),
      ...optionalValue(item, 'collaboration', 'collaboration', (value) =>
        context.richText({
          entityType: 'BrotherCityTranslation',
          legacyId: item.translationId,
          path: 'collaboration',
          value,
        }),
      ),
      ...optionalValue(item, 'url', 'url'),
      ...optionalValue(item, 'imageFileId', 'imageAssetId', (fileId) =>
        context.assetId('description', item.id, 'brother-city-image', fileId),
      ),
    })),
  } as EconomicProfileDescriptionPayload
}

export const transformEconomicProfileStrategy = (
  section: Section<'strategy'>,
  context: EconomicProfileTransformContext,
): EconomicProfileStrategyPayload => {
  const source = section.content
  if (!source) {
    return {
      kind: 'strategy',
      values: [],
      targets: [],
      financialSources: [],
    }
  }
  const rootIdentity = {
    entityType: 'GeneralTranslation',
    legacyId: source.translationId,
  }
  const documentKeys = [
    'strategyBriefFileId',
    'economicalDevelopmentFileId',
    'serviceImprovementFileId',
  ] as const
  return {
    kind: 'strategy',
    ...optionalValue(source, 'selfPositioning', 'vision', (value) =>
      context.richText({
        ...rootIdentity,
        path: 'selfPositioning',
        value,
      }),
    ),
    values: source.mainValues.map((item, index) => ({
      id: context.scalarItemId(
        source.translationId,
        'mainValues',
        item.value,
        scalarOccurrence(source.mainValues, index),
      ),
      position: item.position,
      value: item.value,
    })),
    ...optionalValue(
      source,
      'economicalActivity',
      'economicActivity',
      (value) =>
        context.richText({
          ...rootIdentity,
          path: 'economicalActivity',
          value,
        }),
    ),
    ...(hasAny(source, documentKeys)
      ? {
          documents: {
            ...optionalValue(
              source,
              'strategyBriefFileId',
              'strategy',
              (fileId) =>
                context.assetId(
                  'strategy',
                  'root',
                  'strategy-document',
                  fileId,
                ),
            ),
            ...optionalValue(
              source,
              'economicalDevelopmentFileId',
              'localEconomicDevelopment',
              (fileId) =>
                context.assetId(
                  'strategy',
                  'root',
                  'local-economic-development-document',
                  fileId,
                ),
            ),
            ...optionalValue(
              source,
              'serviceImprovementFileId',
              'serviceImprovement',
              (fileId) =>
                context.assetId(
                  'strategy',
                  'root',
                  'service-improvement-document',
                  fileId,
                ),
            ),
          },
        }
      : {}),
    targets: source.targets.map((target) => ({
      id: context.itemId('StrategicTarget', target.id),
      position: target.order ?? target.position,
      title: target.title,
      tactics: target.tactics.map((tactic) => ({
        id: context.itemId('TacticalTarget', tactic.id),
        position: tactic.order ?? tactic.position,
        title: tactic.title,
        ...optionalValue(tactic, 'actions', 'actions', (value) =>
          context.richText({
            entityType: 'TacticalTargetTranslation',
            legacyId: tactic.translationId,
            path: 'actions',
            value,
          }),
        ),
      })),
    })),
    financialSources: source.financialSources.map((item) => ({
      id: context.itemId('FinancialSource', item.id),
      position: item.position,
      ...optionalValue(item, 'title', 'title'),
      ...optionalValue(item, 'collaboration', 'collaboration', (value) =>
        context.richText({
          entityType: 'FinancialSourceTranslation',
          legacyId: item.translationId,
          path: 'collaboration',
          value,
        }),
      ),
      ...optionalValue(item, 'url', 'url'),
      ...optionalValue(item, 'logoFileId', 'logoAssetId', (fileId) =>
        context.assetId('strategy', item.id, 'financial-source-logo', fileId),
      ),
    })),
  } as EconomicProfileStrategyPayload
}
