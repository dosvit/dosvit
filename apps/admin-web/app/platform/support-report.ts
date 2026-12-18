export type AdminSupportReportInput = {
  readonly municipalityName: string
  readonly municipalityKey: string
  readonly hostname: string
  readonly pagePath: string
  readonly occurredAt: string
  readonly summary: string
  readonly steps: string
  readonly expected: string
  readonly actual: string
}

const clean = (value: string, maximumLength: number): string =>
  value.replace(/\r\n?/gu, '\n').trim().slice(0, maximumLength)

export const createAdminSupportReport = (
  input: AdminSupportReportInput,
): string => {
  const summary = clean(input.summary, 300)
  const steps = clean(input.steps, 4_000)
  const expected = clean(input.expected, 2_000)
  const actual = clean(input.actual, 2_000)

  return [
    '# Звернення до підтримки DOSVIT',
    '',
    `Коротко: ${summary || 'Не вказано'}`,
    '',
    '## Що робили',
    steps || 'Не вказано',
    '',
    '## Очікуваний результат',
    expected || 'Не вказано',
    '',
    '## Фактичний результат',
    actual || 'Не вказано',
    '',
    '## Технічний контекст',
    `Громада: ${clean(input.municipalityName, 300)} (${clean(input.municipalityKey, 80)})`,
    `Адреса: ${clean(input.hostname, 253)}`,
    `Сторінка: ${clean(input.pagePath, 2_000)}`,
    `Час (UTC): ${clean(input.occurredAt, 64)}`,
    '',
    'Звіт не містить токенів, паролів, вкладень або даних облікового запису.',
  ].join('\n')
}
