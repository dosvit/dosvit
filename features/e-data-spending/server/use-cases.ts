import type { EDataSpendingAbout } from '@dosvit/contracts/e-data-spending'
import { sanitizeRichText } from '@dosvit/rich-text'

import type { EDataSpendingAboutMutation } from './model'
import type {
  EDataSpendingAboutUpdateResult,
  EDataSpendingRepository,
} from './repository'

export const updateEDataSpendingAbout = (input: {
  readonly repository: EDataSpendingRepository
  readonly expectedRevision: number
  readonly document: EDataSpendingAbout['document']
  readonly mutation: EDataSpendingAboutMutation
}): Promise<EDataSpendingAboutUpdateResult> => {
  const sanitized = sanitizeRichText(input.document)
  return input.repository.updateAbout(
    input.expectedRevision,
    sanitized.document,
    sanitized.html,
    input.mutation,
  )
}
