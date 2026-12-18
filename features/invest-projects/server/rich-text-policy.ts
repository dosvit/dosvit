import type {
  InvestmentProjectCreate,
  InvestmentProjectUpdate,
} from '@dosvit/contracts/invest-projects'
import type { TiptapDocument } from '@dosvit/contracts/rich-text'
import { sanitizeRichText } from '@dosvit/rich-text'

export type PreparedInvestmentProjectWrite = Omit<
  InvestmentProjectCreate,
  'description' | 'keySteps'
> & {
  readonly description: TiptapDocument
  readonly descriptionHtml: string
  readonly keySteps: TiptapDocument | null
  readonly keyStepsHtml: string | null
}

type InvestmentProjectSubmittedWrite =
  | InvestmentProjectCreate
  | Omit<InvestmentProjectUpdate, 'id' | 'expectedRevision'>

/**
 * Canonical JSON and render HTML are produced together at the server boundary;
 * authored HTML is never accepted as input.
 */
export const prepareInvestmentProjectWrite = (
  input: InvestmentProjectSubmittedWrite,
): PreparedInvestmentProjectWrite => {
  const description = sanitizeRichText(input.description)
  const keySteps =
    input.keySteps === null ? null : sanitizeRichText(input.keySteps)
  return {
    ...input,
    description: description.document,
    descriptionHtml: description.html,
    keySteps: keySteps?.document ?? null,
    keyStepsHtml: keySteps?.html ?? null,
  }
}
