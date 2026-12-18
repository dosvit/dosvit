import type { TiptapDocument } from '@dosvit/contracts/rich-text'

import { convertLegacyStaticPageHtml } from '../static-pages/static-pages-rich-text'
import type { EconomicProfileIssue } from './economic-profile-model'

type SourceIdentity = {
  readonly entityType: string
  readonly legacyId: string
}

export const convertEconomicProfileRichText = (input: {
  readonly value: string | null | undefined
  readonly identity: SourceIdentity
  readonly path: string
  readonly addIssue: (issue: EconomicProfileIssue) => void
}): TiptapDocument | null | undefined => {
  if (typeof input.value === 'undefined' || input.value === null) {
    return input.value
  }
  try {
    const converted = convertLegacyStaticPageHtml(input.value, {
      ...input.identity,
      path: input.path,
    })
    for (const issue of converted.issues) {
      input.addIssue({
        severity: 'blocker',
        code: 'invalid-rich-text',
        ...input.identity,
        path: issue.path,
        message: 'Economic Profile legacy HTML requires reviewed normalization',
      })
    }
    return converted.document
  } catch {
    input.addIssue({
      severity: 'blocker',
      code: 'invalid-rich-text',
      ...input.identity,
      path: input.path,
      message: 'Economic Profile legacy HTML cannot be parsed safely',
    })
    return { type: 'doc', content: [{ type: 'paragraph' }] }
  }
}
