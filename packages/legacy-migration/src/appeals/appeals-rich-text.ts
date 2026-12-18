import { createHash } from 'node:crypto'

import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'
import { convertLegacyStaticPageHtml } from '../static-pages/static-pages-rich-text'
import type {
  AppealsIssues,
  AppealsSourceIdentity,
} from './appeals-plan-issues'

const textFromJson = (value: JsonValue): string => {
  if (Array.isArray(value)) {
    return value.map(textFromJson).filter(Boolean).join(' ')
  }
  if (typeof value !== 'object' || value === null) {
    return ''
  }
  const record = value as Readonly<Record<string, JsonValue>>
  if (record.type === 'text' && typeof record.text === 'string') {
    return record.text
  }
  return Object.values(record).map(textFromJson).filter(Boolean).join(' ')
}

export type ConvertedAppealsRichText = {
  readonly content: JsonValue
  readonly html: string
  readonly text: string
  readonly sourceSha256: string
  readonly targetSha256: string
}

export const convertAppealsRichText = (
  html: string,
  sourceIdentity: AppealsSourceIdentity,
  path: string,
  issues: AppealsIssues,
): ConvertedAppealsRichText => {
  const sourceSha256 = createHash('sha256').update(html).digest('hex')
  try {
    const converted = convertLegacyStaticPageHtml(html, {
      entityType: sourceIdentity.entityType,
      legacyId: sourceIdentity.legacyId,
      path,
    })
    for (const sourceIssue of converted.issues) {
      issues.add(sourceIdentity, {
        severity: sourceIssue.severity,
        code: 'invalid-rich-text',
        path: sourceIssue.path,
        message: 'Legacy Appeals rich text requires reviewed normalization',
      })
    }
    const content = converted.document as unknown as JsonValue
    const text = textFromJson(content).trim()
    return {
      content,
      html: converted.html,
      text,
      sourceSha256,
      targetSha256: checksumJson({ content, html: converted.html, text }),
    }
  } catch {
    issues.add(sourceIdentity, {
      severity: 'blocker',
      code: 'invalid-rich-text',
      path,
      message: 'Legacy Appeals rich text cannot be parsed safely',
    })
    const content = {
      type: 'doc',
      content: [{ type: 'paragraph' }],
    } as const
    return {
      content,
      html: '<p></p>',
      text: '',
      sourceSha256,
      targetSha256: checksumJson({ content, html: '<p></p>', text: '' }),
    }
  }
}
