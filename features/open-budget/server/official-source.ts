import {
  type OpenBudgetOfficialProjection,
  openBudgetOfficialProjectionSchema,
} from '@dosvit/contracts/open-budget'
import { z } from 'zod'

import type { OpenBudgetOfficialProjectionRecord } from './model'
import type { OpenBudgetRepository } from './repository'

const sourceProjectionSchema = openBudgetOfficialProjectionSchema
  .extend({
    sourcePayloadSha256: z.string().regex(/^[a-f0-9]{64}$/u),
  })
  .strict()

/**
 * Unverified transports return unknown. This boundary is the only place a
 * future official HTTP response may become trusted feature data.
 */
export type OfficialBudgetSource = {
  readonly fetchProjection: (budgetId: string) => Promise<unknown>
}

export const parseOfficialBudgetProjection = (
  value: unknown,
): OpenBudgetOfficialProjectionRecord => sourceProjectionSchema.parse(value)

export const synchronizeOfficialBudgetProjection = async (
  source: OfficialBudgetSource,
  repository: Pick<OpenBudgetRepository, 'upsertOfficialProjection'>,
  budgetId: string,
): Promise<OpenBudgetOfficialProjection> => {
  const projection = parseOfficialBudgetProjection(
    await source.fetchProjection(budgetId),
  )
  if (projection.budgetId !== budgetId) {
    throw new Error('Official budget source returned a different budget ID.')
  }
  await repository.upsertOfficialProjection(projection)
  const { sourcePayloadSha256: _sourcePayloadSha256, ...publicProjection } =
    projection
  return publicProjection
}
