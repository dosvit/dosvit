import type {
  EconomicProfileAddress,
  EconomicProfileAssetRole,
  EconomicProfileSectionKey,
} from '@dosvit/contracts/economic-profile'
import type { TiptapDocument } from '@dosvit/contracts/rich-text'

import { checksumJson } from '../canonical-json'
import type {
  EconomicProfileIssue,
  EconomicProfileTargetIdFor,
} from './economic-profile-model'
import { convertEconomicProfileRichText } from './economic-profile-rich-text'
import type {
  EconomicProfileSourceAssetBinding,
  EconomicProfileSourceExport,
} from './economic-profile-source-schema'

type OptionalObject = Readonly<Record<string, unknown>>

export const optionalValue = <
  Source extends OptionalObject,
  SourceKey extends keyof Source,
  TargetKey extends string,
>(
  source: Source,
  sourceKey: SourceKey,
  targetKey: TargetKey,
  convert: (value: NonNullable<Source[SourceKey]>) => unknown = (value) =>
    value,
): Partial<Record<TargetKey, unknown>> => {
  if (
    !Object.hasOwn(source, sourceKey) ||
    typeof source[sourceKey] === 'undefined'
  ) {
    return {}
  }
  const value = source[sourceKey]
  return {
    [targetKey]:
      value === null ? null : convert(value as NonNullable<Source[SourceKey]>),
  } as Partial<Record<TargetKey, unknown>>
}

const exponentToPlain = (value: string): string => {
  const match = /^(-?)(\d+)(?:\.(\d+))?[eE]([+-]?\d+)$/u.exec(value)
  if (!match) {
    return value
  }
  const [, sign = '', whole = '', fraction = '', exponentText = '0'] = match
  const exponent = Number(exponentText)
  const digits = `${whole}${fraction}`
  const decimalIndex = whole.length + exponent
  if (decimalIndex <= 0) {
    return `${sign}0.${'0'.repeat(-decimalIndex)}${digits}`
  }
  if (decimalIndex >= digits.length) {
    return `${sign}${digits}${'0'.repeat(decimalIndex - digits.length)}`
  }
  return `${sign}${digits.slice(0, decimalIndex)}.${digits.slice(decimalIndex)}`
}

export const legacyDecimal = (value: number): string =>
  exponentToPlain(String(Object.is(value, -0) ? 0 : value))

const bindingIdentity = (binding: {
  readonly sectionKey: EconomicProfileSectionKey
  readonly itemLegacyId: string
  readonly role: EconomicProfileAssetRole
  readonly position: number
  readonly fileId: string
}): string =>
  [
    binding.sectionKey,
    binding.itemLegacyId,
    binding.role,
    String(binding.position),
    binding.fileId,
  ].join('/')

export const economicProfileBindingLegacyId = (
  binding: Parameters<typeof bindingIdentity>[0] & {
    readonly sourceEdgeLegacyId?: string | null | undefined
  },
): string =>
  binding.sourceEdgeLegacyId
    ? `${binding.sectionKey}/${binding.role}/source-edge/${binding.sourceEdgeLegacyId}`
    : bindingIdentity(binding)

type RichTextInput = {
  readonly entityType: string
  readonly legacyId: string
  readonly path: string
  readonly value: string | null | undefined
}

export type EconomicProfileTransformContext = {
  readonly itemId: (model: string, legacyId: string) => string
  readonly scalarItemId: (
    translationId: string,
    field: string,
    value: string,
    occurrence: number,
  ) => string
  readonly assetId: (
    sectionKey: EconomicProfileSectionKey,
    itemLegacyId: string,
    role: EconomicProfileAssetRole,
    fileId: string | null | undefined,
    position?: number,
  ) => string | null | undefined
  readonly territorialUnitId: (legacyId: string) => string
  readonly richText: (input: RichTextInput) => TiptapDocument | null | undefined
  readonly sourceBinding: (
    binding: Pick<
      EconomicProfileSourceAssetBinding,
      'sectionKey' | 'itemLegacyId' | 'role' | 'position' | 'fileId'
    >,
  ) => EconomicProfileSourceAssetBinding | undefined
}

export const createEconomicProfileTransformContext = (input: {
  readonly source: EconomicProfileSourceExport
  readonly targetIdFor: EconomicProfileTargetIdFor
  readonly addIssue: (issue: EconomicProfileIssue) => void
}): EconomicProfileTransformContext => {
  const bindingByIdentity = new Map(
    input.source.assets.bindings.map((binding) => [
      bindingIdentity(binding),
      binding,
    ]),
  )
  const unitByLegacyId = new Map(
    input.source.territorialUnitMappings.map(({ legacyId, targetId }) => [
      legacyId,
      targetId,
    ]),
  )
  const itemId = (model: string, legacyId: string): string =>
    input.targetIdFor({
      entityType: `economic-profile-${model.toLowerCase()}`,
      legacyId,
    })
  const sourceBinding: EconomicProfileTransformContext['sourceBinding'] = (
    binding,
  ) => bindingByIdentity.get(bindingIdentity(binding))

  return {
    itemId,
    scalarItemId: (translationId, field, value, occurrence) =>
      itemId(
        'scalar-list-item',
        `${translationId}/${field}/${checksumJson(value)}/${occurrence}`,
      ),
    assetId: (sectionKey, itemLegacyId, role, fileId, itemPosition = 0) => {
      if (typeof fileId === 'undefined' || fileId === null) {
        return fileId
      }
      const binding = sourceBinding({
        sectionKey,
        itemLegacyId,
        role,
        position: itemPosition,
        fileId,
      })
      if (!binding) {
        input.addIssue({
          severity: 'blocker',
          code: 'asset-binding-missing',
          entityType: 'File',
          legacyId: fileId,
          path: `${sectionKey}.${role}`,
          message: 'Economic Profile content asset has no reviewed binding',
        })
      }
      return itemId(
        'asset-binding',
        economicProfileBindingLegacyId(
          binding ?? {
            sectionKey,
            itemLegacyId,
            role,
            position: itemPosition,
            fileId,
          },
        ),
      )
    },
    territorialUnitId: (legacyId) => {
      const targetId = unitByLegacyId.get(legacyId)
      if (!targetId) {
        input.addIssue({
          severity: 'blocker',
          code: 'territorial-unit-unmapped',
          entityType: 'MunicipalityTerritorialUnit',
          legacyId,
          path: 'territorialUnitId',
          message:
            'Economic Profile territorial unit has no reviewed Core mapping',
        })
        return itemId('unresolved-territorial-unit', legacyId)
      }
      return targetId
    },
    richText: ({ entityType, legacyId, path, value }) =>
      convertEconomicProfileRichText({
        value,
        identity: { entityType, legacyId },
        path,
        addIssue: input.addIssue,
      }),
    sourceBinding,
  }
}

type SourceAddress = NonNullable<
  Extract<
    EconomicProfileSourceExport['sections'][number],
    { readonly sectionKey: 'markets' }
  >['content']
>['biggestEmployers'][number]['location']

export const transformEconomicProfileAddress = (
  value: NonNullable<SourceAddress>,
): EconomicProfileAddress | null => {
  const displayParts = [
    value.street,
    value.building,
    value.apartment,
    value.city,
    value.district,
    value.state,
    value.country,
    value.postcode,
  ].filter(
    (part): part is string =>
      typeof part === 'string' && part.trim().length > 0,
  )
  const coordinateLabel =
    typeof value.lat === 'number' && typeof value.lon === 'number'
      ? `${value.lat}, ${value.lon}`
      : null
  const displayLabel = displayParts.join(', ') || coordinateLabel
  if (!displayLabel) {
    return null
  }
  return {
    displayLabel,
    ...optionalValue(value, 'postcode', 'postcode'),
    ...optionalValue(value, 'country', 'country'),
    ...optionalValue(value, 'country_code', 'countryCode', (code) =>
      code.toUpperCase(),
    ),
    ...optionalValue(value, 'state', 'region'),
    ...optionalValue(value, 'district', 'district'),
    ...optionalValue(value, 'city', 'locality'),
    ...optionalValue(value, 'street', 'street'),
    ...optionalValue(value, 'building', 'building'),
    ...optionalValue(value, 'apartment', 'apartment'),
    ...optionalValue(value, 'lat', 'latitude'),
    ...optionalValue(value, 'lon', 'longitude'),
  } as EconomicProfileAddress
}
