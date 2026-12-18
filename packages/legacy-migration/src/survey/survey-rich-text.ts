import { createHash } from 'node:crypto'

import { convertLegacyStaticPageHtml } from '../static-pages/static-pages-rich-text'
import type { SurveyTransformDecisions } from './survey-decisions'
import type { SurveyIssue } from './survey-model'

export type SurveyRichTextResult = {
  readonly document: import('../migration-model').JsonValue
  readonly html: string
  readonly sourceSha256: string
}

const sha256 = (value: string): string =>
  createHash('sha256').update(value).digest('hex')

export const convertSurveyRichText = (input: {
  readonly kind: 'about' | 'survey-description'
  readonly legacyId: string
  readonly sourceHtml: string
  readonly decisions: SurveyTransformDecisions
  readonly usedReplacementKeys: Set<string>
  readonly addIssue: (issue: SurveyIssue) => void
}): SurveyRichTextResult => {
  const sourceSha256 = sha256(input.sourceHtml)
  const key = `${input.kind}:${input.legacyId}`
  const replacement = input.decisions.richTextReplacements.find(
    ({ kind, legacyId }) => kind === input.kind && legacyId === input.legacyId,
  )
  let html = input.sourceHtml
  if (replacement) {
    input.usedReplacementKeys.add(key)
    if (replacement.sourceSha256 !== sourceSha256) {
      input.addIssue({
        severity: 'blocker',
        code: 'decision-conflict',
        entityType: input.kind === 'about' ? 'AboutTranslation' : 'Survey',
        legacyId: input.legacyId,
        path: input.kind === 'about' ? 'body' : 'description',
        message:
          'Reviewed rich-text replacement is bound to different source bytes',
      })
    } else {
      html = replacement.replacementHtml
    }
  }
  const converted = convertLegacyStaticPageHtml(html, {
    entityType: input.kind === 'about' ? 'AboutTranslation' : 'Survey',
    legacyId: input.legacyId,
    path: input.kind === 'about' ? 'body' : 'description',
  })
  for (const issue of converted.issues) {
    input.addIssue({
      severity: issue.severity,
      code: 'invalid-rich-text',
      entityType: issue.entityType,
      legacyId: issue.legacyId,
      path: issue.path,
      message: issue.message,
    })
  }
  return {
    document:
      converted.document as unknown as import('../migration-model').JsonValue,
    html: converted.html,
    sourceSha256,
  }
}
