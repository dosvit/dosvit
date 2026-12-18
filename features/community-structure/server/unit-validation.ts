import type { CommunityStructureUnitWrite } from '@dosvit/contracts/community-structure'

import type {
  StoredCommunityStructureUnit,
  StoredElectedTerm,
} from './unit-model'

export type CommunityStructureWriteConflict =
  | 'slug-conflict'
  | 'hierarchy-conflict'
  | 'kind-conflict'
  | 'term-conflict'

type DatedTerm = Pick<StoredElectedTerm, 'startsOn' | 'endsOn'>

const electedTermsOverlap = (left: DatedTerm, right: DatedTerm): boolean => {
  const leftEndsBeforeRight =
    left.endsOn !== null &&
    right.startsOn !== null &&
    left.endsOn < right.startsOn
  const rightEndsBeforeLeft =
    right.endsOn !== null &&
    left.startsOn !== null &&
    right.endsOn < left.startsOn
  return !leftEndsBeforeRight && !rightEndsBeforeLeft
}

export const validateCommunityStructureWrite = (
  units: readonly StoredCommunityStructureUnit[],
  input: CommunityStructureUnitWrite,
  id?: string,
): CommunityStructureWriteConflict | null => {
  const unitsById = new Map(units.map((unit) => [unit.id, unit]))
  const current = id ? unitsById.get(id) : undefined
  if (current && current.kind !== input.kind) {
    return 'kind-conflict'
  }

  const duplicateSlug = units.some(
    (unit) => unit.slug === input.slug && unit.id !== id,
  )
  if (duplicateSlug) {
    return 'slug-conflict'
  }

  if (input.parentId) {
    const parent = unitsById.get(input.parentId)
    if (!parent || parent.id === id) {
      return 'hierarchy-conflict'
    }
    if (input.status === 'active' && parent.status !== 'active') {
      return 'hierarchy-conflict'
    }

    const visited = new Set(id ? [id] : [])
    let ancestor: StoredCommunityStructureUnit | undefined = parent
    while (ancestor) {
      if (
        visited.has(ancestor.id) ||
        (input.status === 'active' && ancestor.status !== 'active')
      ) {
        return 'hierarchy-conflict'
      }
      visited.add(ancestor.id)
      ancestor = ancestor.parentId
        ? unitsById.get(ancestor.parentId)
        : undefined
    }
  }

  if (
    id &&
    input.status === 'inactive' &&
    units.some(
      (unit) =>
        unit.status === 'active' &&
        (unit.parentId === id ||
          (unit.kind === 'department' && unit.managerId === id)),
    )
  ) {
    return 'hierarchy-conflict'
  }

  if (input.kind === 'department' && input.managerId) {
    const manager = unitsById.get(input.managerId)
    if (
      manager?.kind !== 'person' ||
      manager.id === id ||
      (input.status === 'active' &&
        (manager.status !== 'active' || manager.officeStatus !== 'current'))
    ) {
      return 'hierarchy-conflict'
    }
  }

  if (input.kind !== 'person') {
    return null
  }

  if (
    input.officeStatus === 'current' &&
    (input.departedOn !== null || input.displayAfterDeparture)
  ) {
    return 'term-conflict'
  }

  if (
    id &&
    input.officeStatus === 'former' &&
    units.some(
      (unit) =>
        unit.kind === 'department' &&
        unit.status === 'active' &&
        unit.managerId === id,
    )
  ) {
    return 'hierarchy-conflict'
  }

  const termIds = input.electedTerms.flatMap((term) =>
    term.id ? [term.id] : [],
  )
  if (new Set(termIds).size !== termIds.length) {
    return 'term-conflict'
  }
  const ownedByAnotherPerson = units.some(
    (unit) =>
      unit.kind === 'person' &&
      unit.id !== id &&
      unit.electedTerms.some((term) => termIds.includes(term.id)),
  )
  if (ownedByAnotherPerson) {
    return 'term-conflict'
  }

  if (
    input.electedTerms.some(
      (term) =>
        term.officeStatus === 'current' && input.officeStatus !== 'current',
    )
  ) {
    return 'term-conflict'
  }

  const headTerms =
    input.status === 'active' && input.officeStatus === 'current'
      ? input.electedTerms.filter(
          (term) =>
            term.role === 'community-head' && term.officeStatus === 'current',
        )
      : []
  for (const [index, term] of headTerms.entries()) {
    if (
      headTerms
        .slice(index + 1)
        .some((candidate) => electedTermsOverlap(term, candidate))
    ) {
      return 'term-conflict'
    }
  }

  const overlapsAnotherHead = units.some(
    (unit) =>
      unit.kind === 'person' &&
      unit.id !== id &&
      unit.status === 'active' &&
      unit.officeStatus === 'current' &&
      unit.electedTerms.some(
        (term) =>
          term.role === 'community-head' &&
          term.officeStatus === 'current' &&
          headTerms.some((candidate) => electedTermsOverlap(term, candidate)),
      ),
  )
  return overlapsAnotherHead ? 'term-conflict' : null
}
