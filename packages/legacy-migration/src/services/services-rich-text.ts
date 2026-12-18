import type { JsonValue } from '../migration-model'
import { convertLegacyStaticPageHtml } from '../static-pages/static-pages-rich-text'
import type { ServicesIssue } from './services-model'

export type ServicesConvertedRichText = {
  readonly document: JsonValue
  readonly html: string
  readonly issues: readonly ServicesIssue[]
}

const mapIssueCode = (code: string): ServicesIssue['code'] => {
  if (
    code === 'rich-text-heading-normalized' ||
    code === 'rich-text-container-normalized'
  ) {
    return 'invalid-rich-text'
  }
  if (code === 'unsupported-rich-text') {
    return 'unsupported-rich-text'
  }
  return 'invalid-rich-text'
}

/**
 * Services and Static Pages used the same TinyMCE-era HTML. Keeping one parser
 * prevents their allowlists and canonical rendering from drifting.
 */
export const convertLegacyServicesHtml = (
  html: string | null,
  identity: {
    readonly entityType: string
    readonly legacyId: string
    readonly path: string
  },
): ServicesConvertedRichText => {
  const converted = convertLegacyStaticPageHtml(html ?? '', identity)
  return {
    document: converted.document as unknown as JsonValue,
    html: converted.html,
    issues: converted.issues.map((issue) => ({
      severity: issue.severity,
      code: mapIssueCode(issue.code),
      entityType: issue.entityType,
      legacyId: issue.legacyId,
      path: issue.path,
      message: issue.message,
    })),
  }
}
