import { describe, expect, it } from 'vitest'

import { previewDocumentBulkFilenames } from './bulk-parser'

describe('Documents bulk filename preview', () => {
  it('extracts legacy metadata tokens and strips the extension', () => {
    expect(
      previewDocumentBulkFilenames({
        template:
          '{number} - {title} - {session} - {convocation} - {day}.{month}.{year}',
        fileNames: ['17-А - Тестове рішення - 7 - IV - 03.02.2026.pdf'],
      }),
    ).toMatchObject({
      canStart: true,
      rows: [
        {
          number: '17-А',
          title: 'Тестове рішення',
          session: '7',
          convocation: 'IV',
          publicationDate: '2026-02-03',
          errors: [],
        },
      ],
    })
  })

  it('returns row errors for mismatches and impossible dates', () => {
    const result = previewDocumentBulkFilenames({
      template: '{title}_{day}-{month}-{year}',
      fileNames: ['Не збігається.pdf', 'Рішення_31-02-2026.pdf'],
    })

    expect(result.canStart).toBe(false)
    expect(result.rows[0]?.errors).toContain(
      'Назва файлу не відповідає шаблону.',
    )
    expect(result.rows[1]?.errors).toContain(
      'Назва файлу містить неіснуючу дату.',
    )
  })

  it('rejects templates with repeated variables without throwing', () => {
    const result = previewDocumentBulkFilenames({
      template: '{title}-{title}',
      fileNames: ['Один-Два.pdf'],
    })

    expect(result.canStart).toBe(false)
    expect(result.rows[0]?.errors).toContain(
      'Шаблон має містити унікальні змінні.',
    )
  })
})
