import { describe, expect, it } from 'vitest'

import {
  createEmptyJobVacancy,
  JOB_PDF_MAX_BYTES,
  jobDocumentHasVisibleText,
  reorderJobRows,
  validateJobPdf,
} from './jobs-form'

describe('Jobs browser form helpers', () => {
  it('starts a vacancy with explicit owner and one responsibility row', () => {
    const vacancy = createEmptyJobVacancy('category-id', 'owner-id')
    expect(vacancy.categoryId).toBe('category-id')
    expect(vacancy.owner).toEqual({
      kind: 'community-structure-unit',
      id: 'owner-id',
    })
    expect(vacancy.responsibilities).toEqual([{ text: '', position: 0 }])
  })

  it('normalizes row positions after browser reordering', () => {
    expect(
      reorderJobRows([
        { text: 'A', position: 80 },
        { text: 'B', position: 20 },
      ]),
    ).toEqual([
      { text: 'A', position: 0 },
      { text: 'B', position: 10 },
    ])
  })

  it('requires visible content for a typed resume', () => {
    expect(jobDocumentHasVisibleText({ type: 'doc', content: [] })).toBe(false)
    expect(
      jobDocumentHasVisibleText({
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: '  Досвід роботи  ' }],
          },
        ],
      }),
    ).toBe(true)
  })

  it('rejects wrong, empty and oversized resume files before upload', () => {
    expect(
      validateJobPdf(new File(['x'], 'resume.txt', { type: 'text/plain' })),
    ).toMatchObject({ valid: false })
    expect(
      validateJobPdf(new File([], 'resume.pdf', { type: 'application/pdf' })),
    ).toMatchObject({ valid: false })
    const oversized = new File(
      [new Uint8Array(JOB_PDF_MAX_BYTES + 1)],
      'r.pdf',
      {
        type: 'application/pdf',
      },
    )
    expect(validateJobPdf(oversized)).toMatchObject({ valid: false })
  })
})
