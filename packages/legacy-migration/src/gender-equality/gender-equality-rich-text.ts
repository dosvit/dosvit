import { createHash } from 'node:crypto'

import { convertLegacyStaticPageHtml } from '../static-pages/static-pages-rich-text'
import type { GenderEqualityIssue } from './gender-equality-model'

const targetHtmlByteLimit = 1_000_000

const sha256 = (value: string): string =>
  createHash('sha256').update(value).digest('hex')

export const convertGenderEqualityBody = (input: {
  readonly articleId: string
  readonly sourceBody: string | null
  readonly replacement?:
    | {
        readonly sourceBodySha256: string
        readonly replacementHtml: string
      }
    | undefined
  readonly addIssue: (
    issue: Omit<GenderEqualityIssue, 'entityType' | 'legacyId'>,
  ) => void
}) => {
  const sourceBody = input.sourceBody ?? ''
  const sourceBodySha256 = sha256(sourceBody)
  let selectedBody = sourceBody
  if (input.replacement) {
    if (input.replacement.sourceBodySha256 !== sourceBodySha256) {
      input.addIssue({
        severity: 'blocker',
        code: 'decision-conflict',
        path: 'body',
        message:
          'Reviewed Gender Equality replacement does not match source bytes',
      })
    } else {
      selectedBody = input.replacement.replacementHtml
    }
  }

  try {
    const converted = convertLegacyStaticPageHtml(selectedBody, {
      entityType: 'Article',
      legacyId: input.articleId,
      path: 'body',
    })
    for (const issue of converted.issues) {
      input.addIssue({
        severity: 'blocker',
        code: 'invalid-rich-text',
        path: issue.path,
        message: 'Legacy Gender Equality HTML requires reviewed normalization',
      })
    }
    if (
      new TextEncoder().encode(converted.html).byteLength > targetHtmlByteLimit
    ) {
      input.addIssue({
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'body',
        message: 'Sanitized Gender Equality HTML exceeds the target byte limit',
      })
    }
    return {
      body: converted.document,
      bodyHtml: converted.html,
      sourceBodySha256,
    }
  } catch {
    input.addIssue({
      severity: 'blocker',
      code: 'invalid-rich-text',
      path: 'body',
      message: 'Legacy Gender Equality HTML cannot be parsed safely',
    })
    return {
      body: { type: 'doc', content: [{ type: 'paragraph' }] } as const,
      bodyHtml: '<p></p>',
      sourceBodySha256,
    }
  }
}
