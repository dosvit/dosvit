import { describe, expect, it } from 'vitest'

import { createAdminSupportReport } from './support-report'

describe('admin support report', () => {
  it('produces a bounded municipality-scoped report without identity data', () => {
    const report = createAdminSupportReport({
      municipalityName: 'Вигадана громада',
      municipalityKey: 'fictional-hromada',
      hostname: 'fictional-hromada.example.test',
      pagePath: '/documents?archive=2026',
      occurredAt: '2026-08-01T12:34:56.000Z',
      summary: '  Не відкривається документ  ',
      steps: '1. Відкрити архів\r\n2. Вибрати документ',
      expected: 'Відкрити картку',
      actual: 'Показано повідомлення про помилку',
    })

    expect(report).toContain('Коротко: Не відкривається документ')
    expect(report).toContain('1. Відкрити архів\n2. Вибрати документ')
    expect(report).toContain('fictional-hromada.example.test')
    expect(report).not.toContain('subject')
    expect(report).not.toContain('token')
  })

  it('uses explicit empty-state language and truncates oversized input', () => {
    const report = createAdminSupportReport({
      municipalityName: 'Вигадана громада',
      municipalityKey: 'fictional-hromada',
      hostname: 'fictional-hromada.example.test',
      pagePath: '/support',
      occurredAt: '2026-08-01T12:34:56.000Z',
      summary: '',
      steps: 'x'.repeat(5_000),
      expected: '',
      actual: '',
    })

    expect(report.match(/Не вказано/gu)).toHaveLength(3)
    expect(report).not.toContain('x'.repeat(4_001))
  })
})
