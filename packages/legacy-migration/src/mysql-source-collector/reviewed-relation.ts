import { candidateRows, candidateString } from './candidate-values'
import { LegacySourceCollectorError } from './collector-error'
import type { CandidateBuildContext } from './collector-model'

export type ReviewedRelationEdge = {
  readonly ownerId: string
  readonly relatedId: string
}

export const reviewedRelationEdges = (input: {
  readonly context: CandidateBuildContext
  readonly queryKey: string
  readonly relationTable: string
  readonly ownerReference: string
  readonly relatedReference: string
}): readonly ReviewedRelationEdge[] => {
  const orientation = input.context.review.relationOrientations.find(
    ({ relationTable }) => relationTable === input.relationTable,
  )
  if (!orientation) {
    throw new LegacySourceCollectorError(
      'MYSQL_RELATION_ORIENTATION_MISSING',
      'Reviewed relation orientation is missing',
    )
  }
  const ownerColumn =
    orientation.leftReferences === input.ownerReference &&
    orientation.rightReferences === input.relatedReference
      ? orientation.leftColumn
      : orientation.rightReferences === input.ownerReference &&
          orientation.leftReferences === input.relatedReference
        ? orientation.rightColumn
        : undefined
  const relatedColumn =
    ownerColumn === orientation.leftColumn
      ? orientation.rightColumn
      : ownerColumn === orientation.rightColumn
        ? orientation.leftColumn
        : undefined
  if (!ownerColumn || !relatedColumn) {
    throw new LegacySourceCollectorError(
      'MYSQL_RELATION_ORIENTATION_INVALID',
      'Reviewed relation orientation has unexpected endpoints',
    )
  }
  const edges = candidateRows(input.context, input.queryKey)
    .map((row) => ({
      ownerId: candidateString(row, ownerColumn),
      relatedId: candidateString(row, relatedColumn),
    }))
    .sort(
      (left, right) =>
        left.ownerId.localeCompare(right.ownerId) ||
        left.relatedId.localeCompare(right.relatedId),
    )
  const identities = edges.map(({ ownerId, relatedId }) =>
    JSON.stringify([ownerId, relatedId]),
  )
  if (new Set(identities).size !== identities.length) {
    throw new LegacySourceCollectorError(
      'MYSQL_RELATION_EDGE_DUPLICATE',
      'Reviewed relation query returned duplicate edges',
    )
  }
  return edges
}
