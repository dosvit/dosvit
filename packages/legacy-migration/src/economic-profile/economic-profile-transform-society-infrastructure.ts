import type {
  EconomicProfileEnvironmentPayload,
  EconomicProfileQualityOfLifePayload,
  EconomicProfileTransportPayload,
  EconomicProfileUtilitiesPayload,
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

const ownership = (
  value: 'COMMUNAL' | 'MIXED' | 'PRIVATE',
): 'communal' | 'mixed' | 'private' =>
  value.toLowerCase() as 'communal' | 'mixed' | 'private'

export const transformEconomicProfileEnvironment = (
  section: Section<'environment'>,
  context: EconomicProfileTransformContext,
): EconomicProfileEnvironmentPayload => {
  const source = section.content
  if (!source) {
    return {
      kind: 'environment',
      commercialConstruction: [],
      residentialConstruction: [],
      housingStockYearly: [],
    }
  }
  const rootIdentity = {
    entityType: 'SocietyTranslation',
    legacyId: source.translationId ?? section.sourceRootId ?? 'missing',
  }
  const construction = (
    item: (typeof source.commercialBuildDevelopment)[number],
  ) => ({
    id: context.itemId('BuildStat', item.id),
    position: item.position,
    ...optionalValue(item, 'type', 'type'),
    ...optionalValue(item, 'ownershipType', 'ownership', ownership),
    ...optionalValue(item, 'objectsCount', 'objectsCount'),
    ...optionalValue(
      item,
      'averageMeterPrice',
      'averageSquareMetrePrice',
      legacyDecimal,
    ),
    ...optionalValue(item, 'ocupied', 'occupied'),
    ...optionalValue(item, 'free', 'free'),
    ...optionalValue(item, 'notFinished', 'unfinished'),
  })
  return {
    kind: 'environment',
    ...optionalValue(
      source,
      'environmentalStrategy',
      'environmentalStrategy',
      (value) =>
        context.richText({
          ...rootIdentity,
          path: 'environmentalStrategy',
          value,
        }),
    ),
    commercialConstruction: source.commercialBuildDevelopment.map(construction),
    residentialConstruction: source.livingBuildDevelopment.map(construction),
    housingStockYearly: source.housingStock.map((item) => ({
      id: context.itemId('HousingStockStat', item.id),
      position: item.position,
      ...optionalValue(item, 'year', 'year'),
      ...optionalValue(item, 'privateHousesOccupied', 'privateHousesOccupied'),
      ...optionalValue(
        item,
        'apartmentHousesOccupied',
        'apartmentHousesOccupied',
      ),
      ...optionalValue(item, 'area', 'area', legacyDecimal),
      ...optionalValue(item, 'haveWater', 'waterCoverage', legacyDecimal),
      ...optionalValue(item, 'haveGas', 'gasCoverage', legacyDecimal),
      ...optionalValue(item, 'haveSewerage', 'sewerageCoverage', legacyDecimal),
      ...optionalValue(item, 'haveHeating', 'heatingCoverage', legacyDecimal),
    })),
  } as EconomicProfileEnvironmentPayload
}

export const transformEconomicProfileQualityOfLife = (
  section: Section<'quality-of-life'>,
  context: EconomicProfileTransformContext,
): EconomicProfileQualityOfLifePayload => {
  const source = section.content
  if (!source) {
    return {
      kind: 'quality-of-life',
      educationalInstitutions: [],
      communications: [],
      financialInstitutions: [],
      schools: [],
      culturalInstitutions: [],
      sportsInstitutions: [],
    }
  }
  const counts = source.counts
  return {
    kind: 'quality-of-life',
    educationalInstitutions: source.educationalInstitutions.map((item) => ({
      id: context.itemId('EducationalInstitution', item.id),
      position: item.position,
      ...optionalValue(item, 'type', 'typeKey'),
      ...optionalValue(item, 'number', 'number'),
      ...optionalValue(item, 'comment', 'comment'),
    })),
    counts: {
      ...optionalValue(counts, 'fireStations', 'fireStations'),
      ...optionalValue(counts, 'policeStations', 'policeStations'),
      ...optionalValue(counts, 'emergencyUnits', 'emergencyUnits'),
      ...optionalValue(counts, 'livingBuildings', 'residentialBuildings'),
      ...optionalValue(counts, 'osbb', 'osbb'),
      ...optionalValue(
        counts,
        'healthcareInstitutions',
        'healthcareInstitutions',
      ),
      ...optionalValue(
        counts,
        'medicalSocialInstitutions',
        'medicalSocialInstitutions',
      ),
      ...optionalValue(counts, 'sanatories', 'sanatoriums'),
      ...optionalValue(counts, 'libraries', 'libraries'),
      ...optionalValue(counts, 'natureMonuments', 'naturalMonuments'),
      ...optionalValue(
        counts,
        'architecturalMonuments',
        'architecturalMonuments',
      ),
      ...optionalValue(counts, 'stadiums', 'stadiums'),
      ...optionalValue(counts, 'sportPlaces', 'sportsPlaces'),
      ...optionalValue(counts, 'gyms', 'gyms'),
      ...optionalValue(counts, 'playgrounds', 'playgrounds'),
      ...optionalValue(counts, 'hotels', 'hotels'),
      ...optionalValue(counts, 'caterings', 'cateringEstablishments'),
      ...optionalValue(counts, 'museums', 'museums'),
      ...optionalValue(counts, 'historicalMonuments', 'historicalMonuments'),
      ...optionalValue(
        counts,
        'entertainingEstablishments',
        'entertainmentEstablishments',
      ),
      ...optionalValue(counts, 'massMediaNumber', 'massMedia'),
    },
    communications: source.communications.map((item) => ({
      id: context.itemId('CommunicationsStat', item.id),
      position: item.position,
      ...optionalValue(item, 'title', 'title'),
      ...optionalValue(item, 'head', 'head'),
      ...optionalValue(item, 'phone', 'phone'),
      ...optionalValue(
        item,
        'address',
        'address',
        transformEconomicProfileAddress,
      ),
      ...optionalValue(item, 'clients', 'clients'),
    })),
    financialInstitutions: source.financials.map((item) => ({
      id: context.itemId('FinancialsStat', item.id),
      position: item.position,
      ...optionalValue(item, 'title', 'title'),
      ...optionalValue(item, 'head', 'head'),
      ...optionalValue(item, 'phone', 'phone'),
      ...optionalValue(
        item,
        'address',
        'address',
        transformEconomicProfileAddress,
      ),
    })),
    schools: source.schools.map((item) => ({
      id: context.itemId('SchoolsStat', item.id),
      position: item.position,
      ...optionalValue(item, 'year', 'year'),
      ...optionalValue(item, 'metricTitle', 'metricTitle'),
    })),
    culturalInstitutions: source.culturalBuildingsCapacity.map((item) => ({
      id: context.itemId('CulturalBuildingsCapacityStat', item.id),
      position: item.position,
      ...optionalValue(item, 'title', 'title'),
      ...optionalValue(item, 'capacity', 'capacity'),
      ...optionalValue(item, 'massEvents', 'events', (value) =>
        context.richText({
          entityType: 'CulturalBuildingsCapacityStatTranslation',
          legacyId: item.translationId,
          path: 'massEvents',
          value,
        }),
      ),
    })),
    sportsInstitutions: source.sportObjects.map((item) => ({
      id: context.itemId('SportObjectsStat', item.id),
      position: item.position,
      ...optionalValue(item, 'title', 'title'),
      ...optionalValue(item, 'monthlyVisitors', 'monthlyVisitors'),
    })),
  } as EconomicProfileQualityOfLifePayload
}

export const transformEconomicProfileTransport = (
  section: Section<'transport'>,
  context: EconomicProfileTransformContext,
): EconomicProfileTransportPayload => {
  const source = section.content
  if (!source) {
    return { kind: 'transport', railwayStations: [], busStations: [] }
  }
  const station = (
    item: (typeof source.railwayStations)[number],
    model: 'AutoStation' | 'RailwayStation',
    translationModel: 'AutoStationTranslation' | 'RailwayStationTranslation',
  ) => ({
    id: context.itemId(model, item.id),
    position: item.position,
    ...optionalValue(item, 'name', 'name'),
    ...optionalValue(item, 'body', 'description', (value) =>
      context.richText({
        entityType: translationModel,
        legacyId: item.translationId,
        path: 'body',
        value,
      }),
    ),
  })
  return {
    kind: 'transport',
    ...optionalValue(
      source,
      'generalRoadsTotal',
      'totalRoadLengthKilometres',
      legacyDecimal,
    ),
    ...optionalValue(
      source,
      'generalRigidRoadsTotal',
      'hardSurfaceRoadLengthKilometres',
      legacyDecimal,
    ),
    railwayStations: source.railwayStations.map((item) =>
      station(item, 'RailwayStation', 'RailwayStationTranslation'),
    ),
    busStations: source.autoStations.map((item) =>
      station(item, 'AutoStation', 'AutoStationTranslation'),
    ),
  } as EconomicProfileTransportPayload
}

export const transformEconomicProfileUtilities = (
  section: Section<'utilities'>,
  context: EconomicProfileTransformContext,
): EconomicProfileUtilitiesPayload => {
  const source = section.content
  if (!source) {
    return { kind: 'utilities', electricityYearly: [] }
  }
  const water = optionalValue(source, 'waterSupply', 'water', (value) => {
    const drinkingKeys = [
      'drinkWaterConsumptionTotal',
      'drinkWaterConsumptionByPopulation',
      'drinkWaterConsumptionByEnterprises',
    ] as const
    return {
      ...optionalValue(
        value,
        'networkLength',
        'networkLengthKilometres',
        legacyDecimal,
      ),
      ...optionalValue(value, 'volume', 'suppliedVolume', legacyDecimal),
      ...optionalValue(
        value,
        'wasteNetworkLength',
        'wastewaterNetworkLengthKilometres',
        legacyDecimal,
      ),
      ...optionalValue(value, 'type', 'type', (text) =>
        context.richText({
          entityType: 'WaterSupplyTranslation',
          legacyId: value.translationId ?? value.id,
          path: 'type',
          value: text,
        }),
      ),
      ...optionalValue(value, 'quality', 'quality', (text) =>
        context.richText({
          entityType: 'WaterSupplyTranslation',
          legacyId: value.translationId ?? value.id,
          path: 'quality',
          value: text,
        }),
      ),
      ...optionalValue(value, 'state', 'state', (text) =>
        context.richText({
          entityType: 'WaterSupplyTranslation',
          legacyId: value.translationId ?? value.id,
          path: 'state',
          value: text,
        }),
      ),
      ...(hasAny(value, drinkingKeys)
        ? {
            drinkingConsumption: {
              ...optionalValue(
                value,
                'drinkWaterConsumptionTotal',
                'total',
                legacyDecimal,
              ),
              ...optionalValue(
                value,
                'drinkWaterConsumptionByPopulation',
                'population',
                legacyDecimal,
              ),
              ...optionalValue(
                value,
                'drinkWaterConsumptionByEnterprises',
                'enterprises',
                legacyDecimal,
              ),
            },
          }
        : {}),
    }
  })
  const sewerage = optionalValue(source, 'sewerage', 'sewerage', (value) => ({
    ...optionalValue(value, 'volume', 'volume', legacyDecimal),
    ...optionalValue(
      value,
      'networkLength',
      'networkLengthKilometres',
      legacyDecimal,
    ),
    ...optionalValue(value, 'treatmentPlants', 'treatmentPlants'),
    ...optionalValue(value, 'networkState', 'networkState', (text) =>
      context.richText({
        entityType: 'SewerageTranslation',
        legacyId: value.translationId ?? value.id,
        path: 'networkState',
        value: text,
      }),
    ),
    ...optionalValue(
      value,
      'treatmentPlantsState',
      'treatmentPlantState',
      (text) =>
        context.richText({
          entityType: 'SewerageTranslation',
          legacyId: value.translationId ?? value.id,
          path: 'treatmentPlantsState',
          value: text,
        }),
    ),
  }))
  const heat = optionalValue(source, 'heatSupply', 'heat', (value) => ({
    ...optionalValue(
      value,
      'networkLengthTotal',
      'totalNetworkLengthKilometres',
      legacyDecimal,
    ),
    ...optionalValue(
      value,
      'networkLengthForPopulation',
      'populationNetworkLengthKilometres',
      legacyDecimal,
    ),
    ...optionalValue(
      value,
      'networkLengthForEnterprises',
      'enterpriseNetworkLengthKilometres',
      legacyDecimal,
    ),
  }))
  const gas = optionalValue(source, 'gasSupply', 'gas', (value) => ({
    ...optionalValue(
      value,
      'networkLengthTotal',
      'networkLengthKilometres',
      legacyDecimal,
    ),
    ...optionalValue(value, 'gasifiedHouseholds', 'gasifiedHouseholds'),
  }))
  const wasteKeys = [
    'householdsWithWasteUtilization',
    'wasteSortingStations',
    'wasteUtilization',
    'wasteGrounds',
  ] as const
  return {
    kind: 'utilities',
    ...water,
    ...sewerage,
    ...heat,
    electricityYearly: source.electricityConsumption.map((item) => ({
      id: context.itemId('ElectricityConsumption', item.id),
      position: item.position,
      ...optionalValue(item, 'year', 'year'),
      ...optionalValue(item, 'kwts', 'consumption', legacyDecimal),
      sourceUnit: 'legacy-kW-label',
    })),
    ...gas,
    ...(hasAny(source, wasteKeys)
      ? {
          waste: {
            ...optionalValue(
              source,
              'householdsWithWasteUtilization',
              'servicedHouseholdsPercent',
              legacyDecimal,
            ),
            ...optionalValue(source, 'wasteSortingStations', 'sortingStations'),
            ...optionalValue(
              source,
              'wasteUtilization',
              'utilization',
              (value) =>
                context.richText({
                  entityType: 'InfrastructureTranslation',
                  legacyId:
                    source.translationId ?? section.sourceRootId ?? 'missing',
                  path: 'wasteUtilization',
                  value,
                }),
            ),
            ...optionalValue(
              source,
              'wasteGrounds',
              'disposalGrounds',
              (value) =>
                context.richText({
                  entityType: 'InfrastructureTranslation',
                  legacyId:
                    source.translationId ?? section.sourceRootId ?? 'missing',
                  path: 'wasteGrounds',
                  value,
                }),
            ),
          },
        }
      : {}),
  } as EconomicProfileUtilitiesPayload
}
