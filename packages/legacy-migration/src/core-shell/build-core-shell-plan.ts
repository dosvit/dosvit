/**
 * Converts the allowlisted legacy Core export into one platform import plan.
 *
 * The plan is deterministic and contains explicit blockers for the few source
 * relationships that require a human decision. It never fixes path-bearing
 * domains, conflicting settings, or cross-municipality centers by guessing.
 */

import { domainToASCII } from 'node:url'

import { z } from 'zod'

import { checksumJson } from '../canonical-json'
import { CoreShellImportError } from './core-shell-error'
import type {
  CoreShellException,
  CoreShellExceptions,
  CoreShellIssue,
  CoreShellMigrationValue,
  CoreShellPlan,
  CoreShellPlanRecord,
  LegacyCoreExport,
  LegacyCoreModuleLink,
  LegacyCoreSetting,
} from './core-shell-model'

type LegacyIdentity = {
  readonly entityType: string
  readonly legacyId: string
}

type TargetIdFor = (identity: LegacyIdentity) => string

type ExceptionDecisionKind =
  | 'administrative-center'
  | 'domain-hostnames'
  | 'navigation-setting'
  | `feature-state:${string}`

type ExceptionDecisionTracker = {
  readonly expected: ReadonlySet<string>
  readonly consumed: Set<string>
}

const targetFeaturePublicPaths = {
  appeals: '/appeals',
  broadcasts: '/broadcasts',
  'budget-simulator': '/budget-simulator',
  calendar: '/calendar',
  'community-structure': '/cc-structure',
  documents: '/documents',
  'e-data-spending': '/e-data-spending',
  'economic-profile': '/economic-profile',
  'enterprises-registry': '/enterprises-registry',
  'gender-equality': '/gender-equality',
  'invest-projects': '/invest-projects',
  jobs: '/jobs',
  landing: '/landing',
  links: '/links',
  news: '/news',
  'open-budget': '/open-budget',
  'open-rada': '/open-rada',
  'participation-budget': '/participation-budget',
  petitions: '/petitions',
  'prozorro-tenders': '/prozorro-tenders',
  'public-discussions': '/public-discussions',
  services: '/services',
  'static-pages': '/useful-info',
  survey: '/survey',
} as const satisfies Readonly<Record<string, `/${string}`>>

const knownFeatureKeys = new Set(Object.keys(targetFeaturePublicPaths))

const targetFeaturePublicPath = (featureKey: string): string => {
  const path =
    targetFeaturePublicPaths[
      featureKey as keyof typeof targetFeaturePublicPaths
    ]
  if (!path) {
    throw new CoreShellImportError(
      'CORE_FEATURE_KEY_UNKNOWN',
      'A current Core module link has no reviewed target public route',
    )
  }
  return path
}

const legacyFeatureKeyAliases: Readonly<Record<string, string>> = {
  'cc-structure': 'community-structure',
  'pb-integration': 'participation-budget',
}

export const toTargetFeatureKey = (featureKey: string): string =>
  legacyFeatureKeyAliases[featureKey] ?? featureKey

const hostnamePattern =
  /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/
const featureKeyPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const unknownTimestamp = '1970-01-01T00:00:00.000Z'

const navigationSchema = z
  .object({
    menuDisabled: z.boolean().optional(),
    defaultMainPage: z.string().regex(featureKeyPattern).optional(),
  })
  .strict()

const themeSchema = z.object({ theme: z.string().min(1).max(40) }).strict()

const menuItemSchema = z
  .object({
    module: z.string().regex(featureKeyPattern),
    sort: z.number().int(),
  })
  .strict()
const menuSchema = z.array(menuItemSchema)

const themeAliases: Readonly<Record<string, string>> = {
  defaultTheme: 'sirius',
  blueTheme: 'vega',
  greenTheme: 'rigel',
  darkBlueTheme: 'altair',
  violetTheme: 'aldebaran',
  default: 'sirius',
}

const recordOrder: Readonly<Record<CoreShellMigrationValue['kind'], number>> = {
  region: 10,
  'settlement-type': 20,
  district: 30,
  municipality: 40,
  domain: 50,
  branding: 60,
  feature: 70,
  'legacy-route': 80,
  'territorial-unit': 90,
  'municipality-geography': 100,
}

const exceptionDecisionKey = (
  municipalityLegacyId: string,
  kind: ExceptionDecisionKind,
): string => `${municipalityLegacyId}:${kind}`

const createExceptionDecisionTracker = (
  exceptions: CoreShellExceptions,
): ExceptionDecisionTracker => {
  const expected = new Set<string>()
  for (const [municipalityLegacyId, exception] of Object.entries(
    exceptions.municipalities,
  )) {
    if (exception.domainHostnames) {
      expected.add(
        exceptionDecisionKey(municipalityLegacyId, 'domain-hostnames'),
      )
    }
    if (exception.navigationSettingLegacyId) {
      expected.add(
        exceptionDecisionKey(municipalityLegacyId, 'navigation-setting'),
      )
    }
    if (exception.administrativeCenter) {
      expected.add(
        exceptionDecisionKey(municipalityLegacyId, 'administrative-center'),
      )
    }
    for (const featureKey of Object.keys(exception.featureStates ?? {})) {
      expected.add(
        exceptionDecisionKey(
          municipalityLegacyId,
          `feature-state:${toTargetFeatureKey(featureKey)}`,
        ),
      )
    }
    if (
      !exception.domainHostnames &&
      !exception.navigationSettingLegacyId &&
      !exception.administrativeCenter &&
      Object.keys(exception.featureStates ?? {}).length === 0
    ) {
      throw new CoreShellImportError(
        'CORE_EXCEPTION_EMPTY',
        'A Core exception entry does not contain a reviewed decision',
      )
    }
  }
  return { expected, consumed: new Set() }
}

const consumeExceptionDecision = (
  tracker: ExceptionDecisionTracker,
  municipalityLegacyId: string,
  kind: ExceptionDecisionKind,
): void => {
  const key = exceptionDecisionKey(municipalityLegacyId, kind)
  if (!tracker.expected.has(key) || tracker.consumed.has(key)) {
    throw new CoreShellImportError(
      'CORE_EXCEPTION_CONSUMPTION_INVALID',
      'A Core exception decision was consumed outside its reviewed source issue',
    )
  }
  tracker.consumed.add(key)
}

const assertAllExceptionDecisionsConsumed = (
  tracker: ExceptionDecisionTracker,
): void => {
  if (tracker.consumed.size !== tracker.expected.size) {
    throw new CoreShellImportError(
      'CORE_EXCEPTION_UNUSED',
      'A Core exception decision does not resolve a detected source issue',
    )
  }
}

const normalizedTimestamp = (value: string | null): string => {
  if (value === null) {
    return unknownTimestamp
  }
  const isoCandidate = value.includes('T')
    ? value
    : `${value.replace(' ', 'T')}Z`
  const parsed = new Date(isoCandidate)
  if (Number.isNaN(parsed.valueOf())) {
    throw new CoreShellImportError(
      'CORE_SOURCE_TIMESTAMP_INVALID',
      'A selected Core timestamp is not parseable',
    )
  }
  return parsed.toISOString()
}

const normalizeHostname = (raw: string): string | null => {
  const trimmed = raw.trim().toLowerCase().replace(/\.$/, '')
  const containsRoutingParts =
    trimmed.includes('://') ||
    trimmed.includes('/') ||
    trimmed.includes('?') ||
    trimmed.includes('#') ||
    trimmed.includes(':')
  if (containsRoutingParts) {
    return null
  }
  const ascii = domainToASCII(trimmed)
  return hostnamePattern.test(ascii) ? ascii : null
}

const addRecord = (
  records: CoreShellPlanRecord[],
  targetIds: Set<string>,
  identity: LegacyIdentity,
  value: CoreShellMigrationValue,
  targetIdFor: TargetIdFor,
): void => {
  const targetId = targetIdFor(identity)
  if (targetIds.has(targetId)) {
    throw new CoreShellImportError(
      'CORE_DUPLICATE_TARGET_ID',
      'Core shell plan contains a duplicate deterministic identity',
    )
  }
  targetIds.add(targetId)
  records.push({ identity, value })
}

const settingsFor = (
  source: LegacyCoreExport,
  municipalityLegacyId: string,
  name: string,
  key: string,
): readonly LegacyCoreSetting[] =>
  source.settings
    .filter(
      (setting) =>
        setting.municipalityLegacyId === municipalityLegacyId &&
        setting.name === name &&
        setting.key === key,
    )
    .sort((left, right) => Number(left.legacyId) - Number(right.legacyId))

const canonicalSettingValue = (setting: LegacyCoreSetting): string =>
  checksumJson(setting.value)

const selectSingleSetting = (
  settings: readonly LegacyCoreSetting[],
  selectedLegacyId: string | undefined,
  conflict: {
    readonly issue: CoreShellIssue
    readonly issues: CoreShellIssue[]
  } | null,
): LegacyCoreSetting | null => {
  if (settings.length === 0) {
    return null
  }
  if (selectedLegacyId) {
    const selected = settings.find(
      (setting) => setting.legacyId === selectedLegacyId,
    )
    if (!selected) {
      throw new CoreShellImportError(
        'CORE_EXCEPTION_SETTING_NOT_FOUND',
        'A Core exception selects a setting that is not present',
      )
    }
    return selected
  }
  const distinctValues = new Set(settings.map(canonicalSettingValue))
  if (distinctValues.size === 1) {
    return settings[0] ?? null
  }
  if (!conflict) {
    throw new CoreShellImportError(
      'CORE_SETTING_ROWS_CONFLICT',
      'A Core setting group has conflicting rows without an exception policy',
    )
  }
  conflict.issues.push(conflict.issue)
  return null
}

const selectNavigationSetting = (
  settings: readonly LegacyCoreSetting[],
  selectedLegacyId: string | undefined,
  municipalityLegacyId: string,
  issues: CoreShellIssue[],
  decisionTracker: ExceptionDecisionTracker,
): LegacyCoreSetting | null => {
  if (settings.length === 0) {
    return null
  }
  const distinctValues = new Set(settings.map(canonicalSettingValue))
  if (distinctValues.size === 1) {
    return settings[0] ?? null
  }
  if (!selectedLegacyId) {
    issues.push({
      code: 'conflicting-navigation',
      municipalityLegacyId,
      sourceRecordLegacyId: null,
    })
    return null
  }
  const selected = settings.find(
    (setting) => setting.legacyId === selectedLegacyId,
  )
  if (!selected) {
    throw new CoreShellImportError(
      'CORE_EXCEPTION_SETTING_NOT_FOUND',
      'A Core exception selects a setting that is not present',
    )
  }
  consumeExceptionDecision(
    decisionTracker,
    municipalityLegacyId,
    'navigation-setting',
  )
  return selected
}

const parseSetting = <Value>(
  setting: LegacyCoreSetting | null,
  schema: z.ZodType<Value>,
  fallback: Value,
): Value => {
  if (!setting) {
    return fallback
  }
  const result = schema.safeParse(setting.value)
  if (!result.success) {
    throw new CoreShellImportError(
      'CORE_SETTING_VALUE_INVALID',
      'A selected Core setting has an incompatible value shape',
    )
  }
  return result.data
}

const parseMenu = (
  source: LegacyCoreExport,
  municipalityLegacyId: string,
  key: 'general' | 'extended',
): ReadonlyMap<string, number> => {
  const settings = settingsFor(source, municipalityLegacyId, 'menu', key)
  const selected = selectSingleSetting(settings, undefined, null)
  const items = parseSetting(selected, menuSchema, [])
  const menu = new Map<string, number>()
  for (const item of items) {
    const featureKey = toTargetFeatureKey(item.module)
    if (menu.has(featureKey)) {
      throw new CoreShellImportError(
        'CORE_MENU_FEATURE_DUPLICATED',
        'A selected Core menu repeats one feature',
      )
    }
    menu.set(featureKey, item.sort)
  }
  return menu
}

const currentFeatureLinks = (
  source: LegacyCoreExport,
  municipalityLegacyId: string,
  featureStateExceptions: NonNullable<CoreShellException['featureStates']>,
  issues: CoreShellIssue[],
  decisionTracker: ExceptionDecisionTracker,
): readonly {
  readonly featureKey: string
  readonly link: LegacyCoreModuleLink
  readonly enabled: boolean
}[] => {
  const moduleNameById = new Map(
    source.modules.map((module) => [
      module.legacyId,
      toTargetFeatureKey(module.name),
    ]),
  )
  const grouped = new Map<string, LegacyCoreModuleLink[]>()
  for (const link of source.moduleLinks) {
    if (
      link.municipalityLegacyId !== municipalityLegacyId ||
      link.deletedAt !== null
    ) {
      continue
    }
    const featureKey = moduleNameById.get(link.moduleLegacyId)
    if (!featureKey) {
      throw new CoreShellImportError(
        'CORE_MODULE_REFERENCE_MISSING',
        'A Core module link references a missing module catalog row',
      )
    }
    if (!knownFeatureKeys.has(featureKey)) {
      throw new CoreShellImportError(
        'CORE_FEATURE_KEY_UNKNOWN',
        'A current Core module link uses a feature outside the reviewed registry',
      )
    }
    const featureLinks = grouped.get(featureKey) ?? []
    featureLinks.push(link)
    grouped.set(featureKey, featureLinks)
  }

  const result: {
    readonly featureKey: string
    readonly link: LegacyCoreModuleLink
    readonly enabled: boolean
  }[] = []
  for (const [featureKey, links] of [...grouped].sort(([left], [right]) =>
    left.localeCompare(right),
  )) {
    const authoritative = links.filter(
      (link) => link.status === 'active' || link.status === 'inactive',
    )
    if (authoritative.length > 1) {
      throw new CoreShellImportError(
        'CORE_MULTIPLE_AUTHORITATIVE_FEATURE_ROWS',
        'A Core municipality has multiple authoritative rows for one feature',
      )
    }
    const selected = authoritative[0]
    if (selected) {
      result.push({
        featureKey,
        link: selected,
        enabled: selected.status === 'active',
      })
      continue
    }

    const matchingExceptionStates = Object.entries(featureStateExceptions)
      .filter(
        ([exceptionFeatureKey]) =>
          toTargetFeatureKey(exceptionFeatureKey) === featureKey,
      )
      .map(([, state]) => state)
    if (matchingExceptionStates.length > 1) {
      throw new CoreShellImportError(
        'CORE_EXCEPTION_FEATURE_DUPLICATED',
        'Feature-state exceptions repeat one canonical target feature',
      )
    }
    const exceptionState = matchingExceptionStates[0]
    const transitionLink = [...links].sort(
      (left, right) => Number(right.legacyId) - Number(left.legacyId),
    )[0]
    if (!transitionLink) {
      continue
    }
    if (!exceptionState) {
      issues.push({
        code: 'transition-only-feature',
        municipalityLegacyId,
        sourceRecordLegacyId: transitionLink.legacyId,
      })
      continue
    }
    consumeExceptionDecision(
      decisionTracker,
      municipalityLegacyId,
      `feature-state:${featureKey}`,
    )
    const selectedTransitionLink =
      exceptionState.decision === 'enabled'
        ? links.find(
            (link) => link.legacyId === exceptionState.sourceRecordLegacyId,
          )
        : transitionLink
    if (!selectedTransitionLink) {
      throw new CoreShellImportError(
        'CORE_EXCEPTION_FEATURE_SOURCE_INVALID',
        'An enabled transition-only feature selects a source row outside that municipality and feature',
      )
    }
    result.push({
      featureKey,
      link: selectedTransitionLink,
      enabled: exceptionState.decision === 'enabled',
    })
  }
  return result
}

const resolveDomains = (
  legacyDomains: readonly string[],
  municipalityKey: string,
  override: readonly string[] | undefined,
): readonly string[] | null => {
  const candidates =
    override ??
    (legacyDomains.length > 0
      ? legacyDomains
      : [`${municipalityKey}.dosvit.org.ua`])
  const normalized = candidates.map(normalizeHostname)
  if (normalized.some((hostname) => hostname === null)) {
    return null
  }
  return [...new Set(normalized as string[])]
}

const countRecords = (
  records: readonly CoreShellPlanRecord[],
): Readonly<Record<CoreShellMigrationValue['kind'], number>> => {
  const counts = Object.fromEntries(
    Object.keys(recordOrder).map((kind) => [kind, 0]),
  ) as Record<CoreShellMigrationValue['kind'], number>
  for (const record of records) {
    counts[record.value.kind] += 1
  }
  return counts
}

export const buildCoreShellPlan = (
  source: LegacyCoreExport,
  exceptions: CoreShellExceptions,
  targetIdFor: TargetIdFor,
): CoreShellPlan => {
  const records: CoreShellPlanRecord[] = []
  const issues: CoreShellIssue[] = []
  const targetIds = new Set<string>()
  const decisionTracker = createExceptionDecisionTracker(exceptions)
  const currentMunicipalities = source.municipalities.filter(
    (municipality) => municipality.deletedAt === null,
  )
  const currentMunicipalityIds = new Set(
    currentMunicipalities.map((municipality) => municipality.legacyId),
  )
  const regionsById = new Map(
    source.regions.map((region) => [region.legacyId, region]),
  )
  const unitsById = new Map(
    source.territorialUnits.map((unit) => [unit.legacyId, unit]),
  )

  for (const region of source.regions) {
    addRecord(
      records,
      targetIds,
      { entityType: 'region', legacyId: region.legacyId },
      {
        kind: 'region',
        name: region.name,
        createdAt: normalizedTimestamp(region.createdAt),
        updatedAt: normalizedTimestamp(region.updatedAt ?? region.createdAt),
      },
      targetIdFor,
    )
  }
  for (const settlementType of source.settlementTypes) {
    addRecord(
      records,
      targetIds,
      { entityType: 'settlement-type', legacyId: settlementType.legacyId },
      {
        kind: 'settlement-type',
        name: settlementType.name,
        createdAt: normalizedTimestamp(settlementType.createdAt),
        updatedAt: normalizedTimestamp(
          settlementType.updatedAt ?? settlementType.createdAt,
        ),
      },
      targetIdFor,
    )
  }
  for (const district of source.districts) {
    if (!regionsById.has(district.regionLegacyId)) {
      throw new CoreShellImportError(
        'CORE_DISTRICT_REGION_MISSING',
        'A Core district references a missing region',
      )
    }
    addRecord(
      records,
      targetIds,
      { entityType: 'district', legacyId: district.legacyId },
      {
        kind: 'district',
        regionId: targetIdFor({
          entityType: 'region',
          legacyId: district.regionLegacyId,
        }),
        name: district.name,
        createdAt: normalizedTimestamp(district.createdAt),
        updatedAt: normalizedTimestamp(
          district.updatedAt ?? district.createdAt,
        ),
      },
      targetIdFor,
    )
  }

  for (const municipality of currentMunicipalities) {
    const municipalityException =
      exceptions.municipalities[municipality.legacyId] ?? {}
    const region = regionsById.get(municipality.regionLegacyId)
    if (!region) {
      throw new CoreShellImportError(
        'CORE_MUNICIPALITY_REGION_MISSING',
        'A current Core municipality references a missing region',
      )
    }
    const municipalityId = targetIdFor({
      entityType: 'municipality',
      legacyId: municipality.legacyId,
    })
    const navigationSetting = selectNavigationSetting(
      settingsFor(source, municipality.legacyId, 'layout', 'navigation'),
      municipalityException.navigationSettingLegacyId,
      municipality.legacyId,
      issues,
      decisionTracker,
    )
    const navigation = parseSetting(navigationSetting, navigationSchema, {
      menuDisabled: false,
      defaultMainPage: 'landing',
    })
    const themeSetting = selectSingleSetting(
      settingsFor(source, municipality.legacyId, 'layout', 'theme'),
      undefined,
      null,
    )
    const themeValue = parseSetting(themeSetting, themeSchema, {
      theme: 'sirius',
    }).theme
    const theme = themeAliases[themeValue] ?? themeValue.toLowerCase()

    addRecord(
      records,
      targetIds,
      { entityType: 'municipality', legacyId: municipality.legacyId },
      {
        kind: 'municipality',
        key: municipality.key,
        name: municipality.name,
        shortName: municipality.name,
        regionName: region.name,
        timezone: 'Europe/Kyiv',
        theme,
        defaultFeatureKey: toTargetFeatureKey(
          navigation.defaultMainPage ?? 'landing',
        ),
        menuEnabled: !(navigation.menuDisabled ?? false),
        createdAt: normalizedTimestamp(municipality.createdAt),
        updatedAt: normalizedTimestamp(
          municipality.updatedAt ?? municipality.createdAt,
        ),
      },
      targetIdFor,
    )

    const sourceDomains = resolveDomains(
      municipality.domains,
      municipality.key,
      undefined,
    )
    let domains = sourceDomains
    if (!sourceDomains && municipalityException.domainHostnames) {
      domains = resolveDomains(
        municipality.domains,
        municipality.key,
        municipalityException.domainHostnames,
      )
      if (!domains) {
        throw new CoreShellImportError(
          'CORE_EXCEPTION_DOMAIN_INVALID',
          'A Core domain exception does not contain normalized hostnames',
        )
      }
      consumeExceptionDecision(
        decisionTracker,
        municipality.legacyId,
        'domain-hostnames',
      )
    }
    if (!domains) {
      issues.push({
        code: 'invalid-domain',
        municipalityLegacyId: municipality.legacyId,
        sourceRecordLegacyId: null,
      })
    } else {
      for (const [domainIndex, hostname] of domains.entries()) {
        addRecord(
          records,
          targetIds,
          {
            entityType: 'municipality-domain',
            legacyId: `${municipality.legacyId}:${hostname}`,
          },
          {
            kind: 'domain',
            municipalityId,
            hostname,
            isPrimary: domainIndex === 0,
            createdAt: normalizedTimestamp(municipality.createdAt),
            updatedAt: normalizedTimestamp(
              municipality.updatedAt ?? municipality.createdAt,
            ),
          },
          targetIdFor,
        )
      }
    }

    addRecord(
      records,
      targetIds,
      { entityType: 'municipality-branding', legacyId: municipality.legacyId },
      {
        kind: 'branding',
        municipalityId,
        metaTitle: municipality.metaTitle,
        metaDescription: municipality.metaDescription,
        legacyLogoSourcePath: municipality.logoSourcePath,
        legacyShareImageSourcePath: municipality.shareImageSourcePath,
        createdAt: normalizedTimestamp(municipality.createdAt),
        updatedAt: normalizedTimestamp(
          municipality.updatedAt ?? municipality.createdAt,
        ),
      },
      targetIdFor,
    )

    const generalMenu = parseMenu(source, municipality.legacyId, 'general')
    const extendedMenu = parseMenu(source, municipality.legacyId, 'extended')
    const features = currentFeatureLinks(
      source,
      municipality.legacyId,
      municipalityException.featureStates ?? {},
      issues,
      decisionTracker,
    )
    const defaultOrders = [...features]
      .map(({ featureKey }) => featureKey)
      .sort((left, right) => left.localeCompare(right))
    for (const { featureKey, link, enabled } of features) {
      const defaultOrder = defaultOrders.indexOf(featureKey)
      const navigationOrder = generalMenu.get(featureKey)
      const extendedNavigationOrder = extendedMenu.get(featureKey)
      const createdAt = normalizedTimestamp(link.createdAt)
      const updatedAt = normalizedTimestamp(link.updatedAt ?? link.createdAt)

      addRecord(
        records,
        targetIds,
        {
          entityType: 'municipality-feature',
          legacyId: `${municipality.legacyId}:${featureKey}`,
        },
        {
          kind: 'feature',
          municipalityId,
          featureKey,
          enabled,
          navigationEnabled: navigationOrder !== undefined,
          navigationOrder: navigationOrder ?? 10_000 + defaultOrder,
          adminNavigationEnabled: link.favourite,
          extendedNavigationEnabled: extendedNavigationOrder !== undefined,
          extendedNavigationOrder: extendedNavigationOrder ?? null,
          createdAt,
          updatedAt,
        },
        targetIdFor,
      )
      addRecord(
        records,
        targetIds,
        {
          entityType: 'municipality-legacy-route',
          legacyId: `${municipality.legacyId}:${link.slug}`,
        },
        {
          kind: 'legacy-route',
          municipalityId,
          featureKey,
          fromPath: `/${link.slug}`,
          toPath: targetFeaturePublicPath(featureKey),
          createdAt,
          updatedAt,
        },
        targetIdFor,
      )
    }
  }

  for (const unit of source.territorialUnits) {
    if (!currentMunicipalityIds.has(unit.municipalityLegacyId)) {
      continue
    }
    addRecord(
      records,
      targetIds,
      { entityType: 'territorial-unit', legacyId: unit.legacyId },
      {
        kind: 'territorial-unit',
        municipalityId: targetIdFor({
          entityType: 'municipality',
          legacyId: unit.municipalityLegacyId,
        }),
        districtId: targetIdFor({
          entityType: 'district',
          legacyId: unit.districtLegacyId,
        }),
        settlementTypeId: targetIdFor({
          entityType: 'settlement-type',
          legacyId: unit.settlementTypeLegacyId,
        }),
        name: unit.name,
        legacySlug: unit.legacySlug,
        areaSquareKilometers: unit.areaSquareKilometers,
        population: unit.population,
        createdAt: normalizedTimestamp(unit.createdAt),
        updatedAt: normalizedTimestamp(unit.updatedAt ?? unit.createdAt),
      },
      targetIdFor,
    )
  }

  for (const municipality of currentMunicipalities) {
    const municipalityException =
      exceptions.municipalities[municipality.legacyId] ?? {}
    let administrativeCenterLegacyId = municipality.administrativeCenterLegacyId
    if (administrativeCenterLegacyId) {
      const center = unitsById.get(administrativeCenterLegacyId)
      if (!center) {
        throw new CoreShellImportError(
          'CORE_ADMINISTRATIVE_CENTER_MISSING',
          'A current municipality references a missing administrative center',
        )
      }
      if (center.municipalityLegacyId !== municipality.legacyId) {
        const decision = municipalityException.administrativeCenter
        if (!decision) {
          issues.push({
            code: 'cross-municipality-administrative-center',
            municipalityLegacyId: municipality.legacyId,
            sourceRecordLegacyId: administrativeCenterLegacyId,
          })
          administrativeCenterLegacyId = null
        } else {
          consumeExceptionDecision(
            decisionTracker,
            municipality.legacyId,
            'administrative-center',
          )
          if (decision.decision === 'replace') {
            const replacement = unitsById.get(decision.territorialUnitLegacyId)
            if (
              !replacement ||
              replacement.municipalityLegacyId !== municipality.legacyId
            ) {
              throw new CoreShellImportError(
                'CORE_EXCEPTION_CENTER_INVALID',
                'A replacement administrative center is absent or belongs to another municipality',
              )
            }
            administrativeCenterLegacyId = replacement.legacyId
          }
        }
      }
    }

    addRecord(
      records,
      targetIds,
      {
        entityType: 'municipality-geography',
        legacyId: municipality.legacyId,
      },
      {
        kind: 'municipality-geography',
        municipalityId: targetIdFor({
          entityType: 'municipality',
          legacyId: municipality.legacyId,
        }),
        regionId: targetIdFor({
          entityType: 'region',
          legacyId: municipality.regionLegacyId,
        }),
        administrativeCenterId: administrativeCenterLegacyId
          ? targetIdFor({
              entityType: 'territorial-unit',
              legacyId: administrativeCenterLegacyId,
            })
          : null,
        createdAt: normalizedTimestamp(municipality.createdAt),
        updatedAt: normalizedTimestamp(
          municipality.updatedAt ?? municipality.createdAt,
        ),
      },
      targetIdFor,
    )
  }

  records.sort((left, right) => {
    const kindOrder =
      recordOrder[left.value.kind] - recordOrder[right.value.kind]
    return kindOrder !== 0
      ? kindOrder
      : left.identity.legacyId.localeCompare(right.identity.legacyId, 'en', {
          numeric: true,
        })
  })

  assertAllExceptionDecisionsConsumed(decisionTracker)

  return {
    records,
    issues,
    counts: countRecords(records),
    excluded: {
      softDeletedMunicipalities:
        source.municipalities.length - currentMunicipalities.length,
      softDeletedModuleLinks: source.moduleLinks.filter(
        (link) => link.deletedAt !== null,
      ).length,
      historicalModuleLinks: source.moduleLinks.filter(
        (link) =>
          link.deletedAt === null &&
          currentMunicipalityIds.has(link.municipalityLegacyId) &&
          link.status !== 'active' &&
          link.status !== 'inactive',
      ).length,
      unsupportedSourceColumns: 'not-read',
    },
  }
}
