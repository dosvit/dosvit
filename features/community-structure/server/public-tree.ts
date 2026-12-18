import type {
  CommunityStructurePublicUnit,
  CommunityStructureTreeNode,
} from '@dosvit/contracts/community-structure'

import {
  communityStructureUnitLabel,
  communityStructureUnitPosition,
  compareStoredUnits,
  isElectedTermCurrent,
  type StoredCommunityStructureUnit,
} from './unit-model'

const isVisiblePerson = (unit: StoredCommunityStructureUnit): boolean => {
  if (unit.kind !== 'person' || unit.officeStatus === 'current') {
    return true
  }
  return unit.displayAfterDeparture
}

const toPublicUnit = (
  unit: StoredCommunityStructureUnit,
  now: Date,
): CommunityStructurePublicUnit => {
  const hasCurrentTerm =
    unit.kind === 'person' &&
    unit.officeStatus === 'current' &&
    unit.electedTerms.some((term) => isElectedTermCurrent(term, now))
  const isFormerDeputy =
    unit.kind === 'person' &&
    unit.officeStatus === 'former' &&
    unit.electedTerms.some((term) => term.role === 'deputy')

  return {
    id: unit.id,
    slug: unit.slug,
    kind: unit.kind,
    label: communityStructureUnitLabel(unit),
    position: communityStructureUnitPosition(unit),
    sortOrder: unit.sortOrder,
    departureLabel:
      unit.kind === 'person' &&
      unit.officeStatus === 'former' &&
      !hasCurrentTerm
        ? isFormerDeputy
          ? 'Каденцію завершено'
          : 'Посаду залишено'
        : null,
  }
}

const normalizedSearchText = (unit: StoredCommunityStructureUnit): string => {
  const values =
    unit.kind === 'person'
      ? [unit.familyName, unit.givenName, unit.patronymic, unit.position]
      : [unit.title, unit.description]
  return values.filter(Boolean).join(' ').toLocaleLowerCase('uk-UA')
}

export const buildCommunityStructureTree = (
  units: readonly StoredCommunityStructureUnit[],
  search: string | undefined,
  now: Date,
): {
  readonly roots: CommunityStructureTreeNode[]
  readonly total: number
} => {
  const visible = units
    .filter(
      (unit) =>
        unit.status === 'active' &&
        unit.displayInStructure &&
        isVisiblePerson(unit),
    )
    .sort(compareStoredUnits)
  const visibleIds = new Set(visible.map((unit) => unit.id))
  const childrenByParent = new Map<
    string | null,
    StoredCommunityStructureUnit[]
  >()

  for (const unit of visible) {
    if (unit.parentId !== null && !visibleIds.has(unit.parentId)) {
      continue
    }
    const parentId = unit.parentId
    const children = childrenByParent.get(parentId) ?? []
    children.push(unit)
    childrenByParent.set(parentId, children)
  }

  const query = search?.trim().toLocaleLowerCase('uk-UA')
  let matched = 0
  let rendered = 0
  const build = (
    unit: StoredCommunityStructureUnit,
    ancestors: ReadonlySet<string>,
  ): CommunityStructureTreeNode | null => {
    if (ancestors.has(unit.id)) {
      return null
    }
    const nextAncestors = new Set(ancestors).add(unit.id)
    const children = (childrenByParent.get(unit.id) ?? [])
      .map((child) => build(child, nextAncestors))
      .filter((child): child is CommunityStructureTreeNode => child !== null)
    const unitMatches = !query || normalizedSearchText(unit).includes(query)
    if (query && unitMatches) {
      matched += 1
    }
    if (!unitMatches && children.length === 0) {
      return null
    }
    rendered += 1
    return { unit: toPublicUnit(unit, now), children }
  }

  const roots = (childrenByParent.get(null) ?? [])
    .map((unit) => build(unit, new Set()))
    .filter((node): node is CommunityStructureTreeNode => node !== null)

  return {
    roots,
    total: query ? matched : rendered,
  }
}
