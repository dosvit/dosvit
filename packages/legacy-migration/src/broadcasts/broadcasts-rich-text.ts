import { createHash } from 'node:crypto'

import { convertLegacyStaticPageHtml } from '../static-pages/static-pages-rich-text'
import type { BroadcastsIssue } from './broadcasts-model'

const targetHtmlByteLimit = 1_000_000

const sha256 = (value: string): string =>
  createHash('sha256').update(value).digest('hex')

export const convertBroadcastsAboutBody = (input: {
  readonly translationId: string
  readonly sourceBody: string
  readonly replacement?:
    | {
        readonly sourceBodySha256: string
        readonly replacementHtml: string
      }
    | undefined
  readonly addIssue: (
    issue: Omit<BroadcastsIssue, 'entityType' | 'legacyId'>,
  ) => void
}) => {
  const sourceBodySha256 = sha256(input.sourceBody)
  let selectedBody = input.sourceBody
  if (input.replacement) {
    if (input.replacement.sourceBodySha256 !== sourceBodySha256) {
      input.addIssue({
        severity: 'blocker',
        code: 'decision-conflict',
        path: 'body',
        message: 'Reviewed Broadcasts replacement does not match source bytes',
      })
    } else {
      selectedBody = input.replacement.replacementHtml
    }
  }

  try {
    const converted = convertLegacyStaticPageHtml(selectedBody, {
      entityType: 'AboutTranslation',
      legacyId: input.translationId,
      path: 'body',
    })
    for (const conversionIssue of converted.issues) {
      input.addIssue({
        severity:
          conversionIssue.severity === 'warning' ? 'warning' : 'blocker',
        code: 'invalid-rich-text',
        path: conversionIssue.path,
        message:
          conversionIssue.severity === 'warning'
            ? 'Legacy Broadcasts HTML was normalized by the reviewed allowlist'
            : 'Legacy Broadcasts HTML requires a reviewed replacement',
      })
    }
    if (
      new TextEncoder().encode(converted.html).byteLength > targetHtmlByteLimit
    ) {
      input.addIssue({
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'body',
        message:
          'Sanitized Broadcasts About HTML exceeds the target byte limit',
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
      message: 'Legacy Broadcasts About HTML cannot be parsed safely',
    })
    return {
      body: { type: 'doc', content: [{ type: 'paragraph' }] } as const,
      bodyHtml: '<p></p>',
      sourceBodySha256,
    }
  }
}
