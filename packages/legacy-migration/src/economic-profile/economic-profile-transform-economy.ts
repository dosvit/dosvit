import type {
  EconomicProfileEconomicBasePayload,
  EconomicProfileLandResourcesPayload,
  EconomicProfileMarketsPayload,
  EconomicProfilePopulationPayload,
  EconomicProfileWorkforcePayload,
} from '@dosvit/contracts/economic-profile'

import type { EconomicProfileSourceSection } from './economic-profile-source-schema'
import {
  type EconomicProfileTransformContext,
  legacyDecimal,
  optionalValue,
  transformEconomicProfileAddress,
} from './economic-profile-transform-values'

type Section<Key extends EconomicProfileSourceSection['sectionKey']> = Extract<
  EconomicProfileSourceSection,
  { readonly sectionKey: Key }
>

const hasAny = (value: object, keys: readonly string[]): boolean =>
  keys.some((key) => Object.hasOwn(value, key))

export const transformEconomicProfileLandResources = (
  section: Section<'land-resources'>,
  context: EconomicProfileTransformContext,
): EconomicProfileLandResourcesPayload => {
  const source = section.content
  if (!source) {
    return {
      kind: 'land-resources',
      categories: [],
      commercialParcels: [],
    }
  }
  return {
    kind: 'land-resources',
    categories: source.categories.map((category) => ({
      id: context.itemId('LandCategory', category.id),
      position: category.position,
      ...optionalValue(category, 'title', 'title'),
      ...optionalValue(
        category,
        'square',
        'fallbackAreaHectares',
        legacyDecimal,
      ),
      groups: category.groups.map((group) => ({
        id: context.itemId('LandCategoryGroup', group.id),
        position: group.position,
        ...optionalValue(group, 'title', 'title'),
        ...optionalValue(group, 'area', 'areaHectares', legacyDecimal),
      })),
    })),
    ...optionalValue(
      source,
      'freeLandFileId',
      'freeLandDocumentAssetId',
      (fileId) =>
        context.assetId('land-resources', 'root', 'free-land-document', fileId),
    ),
    commercialParcels: source.commercial.map((parcel) => ({
      id: context.itemId('CommercialLand', parcel.id),
      position: parcel.position,
      ...optionalValue(parcel, 'title', 'title'),
      ...optionalValue(parcel, 'predestination', 'intendedUse'),
      ...optionalValue(parcel, 'square', 'areaHectares', legacyDecimal),
      ...optionalValue(parcel, 'no', 'number'),
      ...optionalValue(parcel, 'generalPlan', 'generalPlan'),
      ...optionalValue(
        parcel,
        'possibleElectricPower',
        'possibleElectricPower',
      ),
      ...optionalValue(parcel, 'possibleGas', 'possibleGas'),
    })),
  } as EconomicProfileLandResourcesPayload
}

export const transformEconomicProfilePopulation = (
  section: Section<'population'>,
  context: EconomicProfileTransformContext,
): EconomicProfilePopulationPayload => {
  const source = section.content
  if (!source) {
    return {
      kind: 'population',
      yearly: [],
      ageGroups: [],
      byTerritorialUnit: [],
      ethnicities: [],
      confessions: [],
    }
  }
  const rootIdentity = {
    entityType: 'PopulationTranslation',
    legacyId: source.translationId ?? section.sourceRootId ?? 'missing',
  }
  const migration = !Object.hasOwn(source, 'migrationRootId')
    ? {}
    : source.migrationRootId === null
      ? { migration: null }
      : {
          migration: {
            yearly: source.migrationStats.map((item) => ({
              id: context.itemId('MigrationStat', item.id),
              position: item.position,
              ...optionalValue(item, 'year', 'year'),
              ...optionalValue(item, 'immigrated', 'immigrated'),
              ...optionalValue(item, 'emmigrated', 'emigrated'),
              ...optionalValue(item, 'localImmigrated', 'locallyImmigrated'),
              ...optionalValue(item, 'born', 'born'),
              ...optionalValue(item, 'died', 'died'),
            })),
            destinations: source.migrationCountries.map((item) => ({
              id: context.itemId('EmigrationCountryStat', item.id),
              position: item.position,
              ...optionalValue(item, 'year', 'year'),
              ...optionalValue(item, 'country', 'country'),
              ...optionalValue(item, 'emmigrated', 'emigrated'),
            })),
          },
        }
  return {
    kind: 'population',
    yearly: source.stats.map((item) => ({
      id: context.itemId('PopulationStat', item.id),
      position: item.position,
      ...optionalValue(item, 'year', 'year'),
      ...optionalValue(item, 'number', 'residents'),
      ...optionalValue(item, 'median', 'medianText'),
      ...optionalValue(item, 'density', 'density', legacyDecimal),
      ...optionalValue(item, 'growth', 'growthPercent', legacyDecimal),
    })),
    ...optionalValue(
      source,
      'demographicTrends',
      'demographicTrends',
      (value) =>
        context.richText({
          ...rootIdentity,
          path: 'demographicTrends',
          value,
        }),
    ),
    ageGroups: source.ages.map((item) => ({
      id: context.itemId('AgeStat', item.id),
      position: item.position,
      ...optionalValue(item, 'from', 'fromAge'),
      ...optionalValue(item, 'to', 'toAge'),
      ...optionalValue(item, 'color', 'colour'),
      ...optionalValue(item, 'malesCount', 'maleCount', legacyDecimal),
      ...optionalValue(item, 'malesPercent', 'malePercent', legacyDecimal),
      ...optionalValue(item, 'femalesCount', 'femaleCount', legacyDecimal),
      ...optionalValue(item, 'femalesPercent', 'femalePercent', legacyDecimal),
    })),
    byTerritorialUnit: source.unitsPopulation.map((item) => ({
      id: context.itemId('UnitPopulation', item.id),
      position: item.position,
      territorialUnitId: context.territorialUnitId(item.unit),
      ...optionalValue(item, 'year', 'year'),
      ...optionalValue(item, 'number', 'residents'),
    })),
    ethnicities: source.ethnicities.map((item) => ({
      id: context.itemId('Ethnicity', item.id),
      position: item.position,
      ...optionalValue(item, 'title', 'title'),
      ...optionalValue(item, 'percent', 'percent', legacyDecimal),
    })),
    confessions: source.confessions.map((item) => ({
      id: context.itemId('Confession', item.id),
      position: item.position,
      ...optionalValue(item, 'title', 'title'),
      ...optionalValue(item, 'percent', 'percent', legacyDecimal),
    })),
    ...migration,
  } as EconomicProfilePopulationPayload
}

export const transformEconomicProfileWorkforce = (
  section: Section<'workforce'>,
  context: EconomicProfileTransformContext,
): EconomicProfileWorkforcePayload => {
  const source = section.content
  if (!source) {
    return {
      kind: 'workforce',
      ableBodiedYearly: [],
      employmentAreas: [],
      educationLevels: [],
      meanSalariesByUnit: [],
      unemploymentByUnit: [],
      employmentSpheres: [],
    }
  }
  const unemployment = !Object.hasOwn(source, 'unemploymentRootId')
    ? {}
    : source.unemploymentRootId === null
      ? { unemployment: null }
      : {
          unemployment: {
            groups: source.unemploymentStats.map((item) => ({
              id: context.itemId('UnemploymentStat', item.id),
              position: item.position,
              ...optionalValue(item, 'sex', 'sex', (sex) =>
                sex === 'MALE' ? 'male' : 'female',
              ),
              ...optionalValue(item, 'from', 'fromAge'),
              ...optionalValue(item, 'to', 'toAge'),
              ...optionalValue(item, 'value', 'value', legacyDecimal),
              ...optionalValue(item, 'percent', 'percent', legacyDecimal),
            })),
            meanDurationYearly: source.unemploymentMeanDurations.map(
              (item) => ({
                id: context.itemId('UnemploymentDuration', item.id),
                position: item.position,
                ...optionalValue(item, 'year', 'year'),
                ...optionalValue(item, 'duration', 'duration', legacyDecimal),
              }),
            ),
          },
        }
  return {
    kind: 'workforce',
    ...optionalValue(source, 'ableBodiedPopulation', 'ableBodiedCurrent'),
    ableBodiedYearly: source.ableBodiedPopulationYearly.map((item) => ({
      id: context.itemId('AbleBodiedPopulation', item.id),
      position: item.position,
      ...optionalValue(item, 'year', 'year'),
      ...optionalValue(item, 'number', 'value'),
    })),
    ...optionalValue(source, 'numberOfWorking', 'employedCurrent'),
    ...optionalValue(
      source,
      'comfortSalary',
      'comfortableSalary',
      legacyDecimal,
    ),
    employmentAreas: source.employmentAreas.map((item) => ({
      id: context.itemId('EmploymentAreaStat', item.id),
      position: item.position,
      ...optionalValue(item, 'title', 'title'),
      ...optionalValue(item, 'value', 'value'),
      ...optionalValue(item, 'percent', 'percent', legacyDecimal),
    })),
    educationLevels: source.workersEducation.map((item) => ({
      id: context.itemId('WorkersEducation', item.id),
      position: item.position,
      ...optionalValue(item, 'alias', 'key'),
      ...optionalValue(item, 'education', 'title'),
      ...optionalValue(item, 'value', 'value'),
      ...optionalValue(item, 'percent', 'percent', legacyDecimal),
    })),
    ...optionalValue(source, 'dailyMigration', 'dailyMigration', legacyDecimal),
    ...optionalValue(source, 'selfEmployed', 'selfEmployed'),
    ...unemployment,
    meanSalariesByUnit: source.meanSalaries.map((series) => ({
      id: context.itemId('MeanSalary', series.id),
      position: series.position,
      territorialUnitId: context.territorialUnitId(series.unit),
      yearly: series.stats.map((item) => ({
        id: context.itemId('MeanSalaryStat', item.id),
        position: item.position,
        ...optionalValue(item, 'year', 'year'),
        ...optionalValue(item, 'value', 'value', legacyDecimal),
      })),
    })),
    unemploymentByUnit: source.unemploymentByUnit.map((series) => ({
      id: context.itemId('UnemploymentByUnit', series.id),
      position: series.position,
      territorialUnitId: context.territorialUnitId(series.unit),
      yearly: series.stats.map((item) => ({
        id: context.itemId('UnemploymentByUnitStat', item.id),
        position: item.position,
        ...optionalValue(item, 'year', 'year'),
        ...optionalValue(item, 'unemployed', 'unemployed'),
        ...optionalValue(item, 'activePercent', 'activePercent', legacyDecimal),
        ...optionalValue(item, 'growthPercent', 'growthPercent', legacyDecimal),
      })),
    })),
    employmentSpheres: source.employmentSpheres.map((sphere) => ({
      id: context.itemId('EmploymentSphere', sphere.id),
      position: sphere.position,
      ...optionalValue(sphere, 'alias', 'key'),
      ...optionalValue(sphere, 'title', 'title'),
      yearly: sphere.stats.map((item) => ({
        id: context.itemId('EmploymentSphereStat', item.id),
        position: item.position,
        ...optionalValue(item, 'year', 'year'),
        ...optionalValue(item, 'value', 'value'),
        ...optionalValue(item, 'percent', 'percent', legacyDecimal),
      })),
    })),
  } as EconomicProfileWorkforcePayload
}

export const transformEconomicProfileMarkets = (
  section: Section<'markets'>,
  context: EconomicProfileTransformContext,
): EconomicProfileMarketsPayload => {
  const source = section.content
  if (!source) {
    return { kind: 'markets', biggestEmployers: [] }
  }
  return {
    kind: 'markets',
    ...optionalValue(source, 'tradingArea', 'tradingArea', legacyDecimal),
    ...optionalValue(source, 'tradingCompanies', 'tradingCompanies'),
    ...optionalValue(
      source,
      'localEconomicSupport',
      'localEconomicSupport',
      (value) =>
        context.richText({
          entityType: 'Markets',
          legacyId: section.sourceRootId ?? 'missing',
          path: 'localEconomicSupport',
          value,
        }),
    ),
    ...optionalValue(source, 'marketsRegistered', 'registeredMarkets'),
    ...optionalValue(
      source,
      'registeredMarketsArea',
      'registeredMarketsArea',
      legacyDecimal,
    ),
    ...optionalValue(source, 'groceryStores', 'groceryStores'),
    ...optionalValue(source, 'otherStores', 'otherStores'),
    ...optionalValue(source, 'entertainmentCenters', 'entertainmentCentres'),
    ...optionalValue(source, 'supermarkets', 'supermarkets'),
    ...optionalValue(source, 'caterings', 'cateringEstablishments'),
    biggestEmployers: source.biggestEmployers.map((item) => ({
      id: context.itemId('Employer', item.id),
      position: item.position,
      ...optionalValue(item, 'title', 'title'),
      ...optionalValue(item, 'activityKinds', 'activityKinds'),
      ...optionalValue(item, 'employees', 'employees'),
      ...optionalValue(
        item,
        'location',
        'address',
        transformEconomicProfileAddress,
      ),
    })),
  } as EconomicProfileMarketsPayload
}

export const transformEconomicProfileEconomicBase = (
  section: Section<'economic-base'>,
  context: EconomicProfileTransformContext,
): EconomicProfileEconomicBasePayload => {
  const source = section.content
  if (!source) {
    return {
      kind: 'economic-base',
      production: [],
      investments: [],
      businesses: [],
      exports: [],
      activitySubjects: [],
      bigCompanies: [],
    }
  }
  const rootIdentity = {
    entityType: 'BasisTranslation',
    legacyId: source.translationId ?? section.sourceRootId ?? 'missing',
  }
  return {
    kind: 'economic-base',
    ...optionalValue(source, 'overview', 'overview', (value) =>
      context.richText({ ...rootIdentity, path: 'overview', value }),
    ),
    production: source.production.map((category) => ({
      id: context.itemId('ProductionCategory', category.id),
      position: category.position,
      ...optionalValue(category, 'alias', 'categoryKey'),
      ...optionalValue(category, 'title', 'title'),
      yearly: category.stats.map((item) => ({
        id: context.itemId('ProductionStat', item.id),
        position: item.position,
        ...optionalValue(item, 'year', 'year'),
        ...optionalValue(item, 'value', 'value', legacyDecimal),
      })),
    })),
    ...optionalValue(source, 'forecast', 'forecast', (value) =>
      context.richText({ ...rootIdentity, path: 'forecast', value }),
    ),
    investments: source.investements.map((item) => {
      const financeKeys = [
        'financeTotal',
        'financeDFRR',
        'financeMB',
        'financeOther',
      ] as const
      return {
        id: context.itemId('InvestmentsStat', item.id),
        position: item.position,
        ...optionalValue(item, 'title', 'title'),
        ...optionalValue(item, 'description', 'description', (value) =>
          context.richText({
            entityType: 'InvestmentsStatTranslation',
            legacyId: item.translationId,
            path: 'description',
            value,
          }),
        ),
        ...optionalValue(
          item,
          'location',
          'address',
          transformEconomicProfileAddress,
        ),
        ...optionalValue(item, 'yearFrom', 'yearFrom'),
        ...optionalValue(item, 'yearTo', 'yearTo'),
        ...optionalValue(item, 'worth', 'worth', legacyDecimal),
        ...(hasAny(item, financeKeys)
          ? {
              financing: {
                ...optionalValue(item, 'financeTotal', 'total', legacyDecimal),
                ...optionalValue(item, 'financeDFRR', 'dfrr', legacyDecimal),
                ...optionalValue(
                  item,
                  'financeMB',
                  'municipalBudget',
                  legacyDecimal,
                ),
                ...optionalValue(item, 'financeOther', 'other', legacyDecimal),
              },
            }
          : {}),
      }
    }),
    businesses: source.businesses.map((item) => ({
      id: context.itemId('Business', item.id),
      position: item.position,
      ...optionalValue(item, 'category', 'category'),
      ...optionalValue(item, 'number', 'number'),
    })),
    exports: source.exports.map((item) => ({
      id: context.itemId('ExportStat', item.id),
      position: item.position,
      ...optionalValue(item, 'category', 'category'),
      ...optionalValue(item, 'year', 'year'),
      ...optionalValue(item, 'value', 'value', legacyDecimal),
    })),
    activitySubjects: source.subjects.map((subject) => ({
      id: context.itemId('EconomicActivitySubject', subject.id),
      position: subject.position,
      ...optionalValue(subject, 'parentId', 'parentId', (parentId) =>
        context.itemId('EconomicActivitySubject', parentId),
      ),
      ...optionalValue(subject, 'title', 'title'),
      yearly: subject.stats.map((item) => ({
        id: context.itemId('EconomicActivitySubjectStat', item.id),
        position: item.position,
        ...optionalValue(item, 'year', 'year'),
        ...optionalValue(item, 'value', 'valueText'),
      })),
    })),
    bigCompanies: source.bigCompanies.map((item) => ({
      id: context.itemId('Company', item.id),
      position: item.position,
      ...optionalValue(item, 'title', 'title'),
      ...optionalValue(item, 'employees', 'employees'),
      ...optionalValue(
        item,
        'location',
        'address',
        transformEconomicProfileAddress,
      ),
    })),
  } as EconomicProfileEconomicBasePayload
}
