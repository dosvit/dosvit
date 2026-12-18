import { createHash } from 'node:crypto'

import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'
import { convertLegacyStaticPageHtml } from '../static-pages/static-pages-rich-text'
import type { JobsTransformDecisions } from './jobs-decisions'
import type { JobsIssue } from './jobs-model'

type RichTextReplacement =
  JobsTransformDecisions['richTextReplacements'][number]

const sha256 = (value: string): string =>
  createHash('sha256').update(value).digest('hex')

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

export type ConvertedJobsRichText = {
  readonly document: JsonValue
  readonly html: string
  readonly text: string
  readonly sourceSha256: string
  readonly targetSha256: string
}

export const convertJobsRichText = (input: {
  readonly html: string | null
  readonly entityType: 'vacancy' | 'resume'
  readonly legacyId: string
  readonly field: RichTextReplacement['field']
  readonly replacement?: RichTextReplacement | undefined
  readonly addIssue: (issue: Omit<JobsIssue, 'entityType' | 'legacyId'>) => void
}): ConvertedJobsRichText => {
  const sourceHtml = input.html ?? ''
  const sourceSha256 = sha256(sourceHtml)
  let selectedHtml = sourceHtml
  if (input.replacement) {
    if (input.replacement.sourceSha256 !== sourceSha256) {
      input.addIssue({
        severity: 'blocker',
        code: 'decision-conflict',
        path: input.field,
        message: 'Reviewed rich-text replacement does not match source bytes',
      })
    } else {
      selectedHtml = input.replacement.replacementHtml
    }
  }

  try {
    const converted = convertLegacyStaticPageHtml(selectedHtml, {
      entityType: input.entityType,
      legacyId: input.legacyId,
      path: input.field,
    })
    for (const issue of converted.issues) {
      input.addIssue({
        severity: issue.severity,
        code: 'invalid-rich-text',
        path: issue.path,
        message: 'Legacy Jobs rich text requires reviewed normalization',
      })
    }
    const document = converted.document as unknown as JsonValue
    const text = textFromJson(document).trim()
    return {
      document,
      html: converted.html,
      text,
      sourceSha256,
      targetSha256: checksumJson({
        document,
        html: converted.html,
        text,
      }),
    }
  } catch {
    input.addIssue({
      severity: 'blocker',
      code: 'invalid-rich-text',
      path: input.field,
      message: 'Legacy Jobs rich text cannot be parsed safely',
    })
    const document = {
      type: 'doc',
      content: [{ type: 'paragraph' }],
    } as const
    return {
      document,
      html: '<p></p>',
      text: '',
      sourceSha256,
      targetSha256: checksumJson({
        document,
        html: '<p></p>',
        text: '',
      }),
    }
  }
}
