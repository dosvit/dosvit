import type {
  DocumentBulkPreview,
  DocumentBulkPreviewInput,
  DocumentBulkPreviewRow,
} from '@dosvit/contracts/documents'

const tokenPattern = /\{(number|title|session|convocation|day|month|year)\}/gu
type BulkToken =
  | 'number'
  | 'title'
  | 'session'
  | 'convocation'
  | 'day'
  | 'month'
  | 'year'

const tokenCapture: Readonly<Record<BulkToken, string>> = {
  number: '(.+?)',
  title: '(.+?)',
  session: '(\\d+)',
  convocation:
    '((?:\\d+)|(?=[MDCLXVI])M*(?:C[MD]|D?C*)(?:X[CL]|L?X*)(?:I[XV]|V?I*))',
  day: '(\\d{2})',
  month: '(\\d{2})',
  year: '(\\d{4})',
}

const escapeRegularExpression = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')

const compileTemplate = (
  template: string,
): {
  readonly expression: RegExp | null
  readonly tokens: readonly BulkToken[]
} => {
  const tokens: BulkToken[] = []
  let source = ''
  let cursor = 0
  for (const match of template.matchAll(tokenPattern)) {
    const index = match.index
    const token = match[1] as BulkToken
    source += escapeRegularExpression(template.slice(cursor, index))
    source += tokenCapture[token]
    tokens.push(token)
    cursor = index + match[0].length
  }
  source += escapeRegularExpression(template.slice(cursor))

  if (tokens.length === 0 || new Set(tokens).size !== tokens.length) {
    return { expression: null, tokens }
  }
  return {
    expression: new RegExp(`^${source}\\.[^.]+$`, 'iu'),
    tokens,
  }
}

const parsedDate = (
  values: Readonly<Partial<Record<BulkToken, string>>>,
  errors: string[],
): string | null => {
  const supplied = [values.day, values.month, values.year].filter(Boolean)
  if (supplied.length === 0) {
    return null
  }
  if (supplied.length !== 3) {
    errors.push('Дата потребує одночасно дня, місяця та року.')
    return null
  }
  const candidate = `${values.year}-${values.month}-${values.day}`
  const date = new Date(`${candidate}T12:00:00.000Z`)
  if (
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== candidate
  ) {
    errors.push('Назва файлу містить неіснуючу дату.')
    return null
  }
  return candidate
}

const previewRow = (
  fileName: string,
  position: number,
  expression: RegExp | null,
  tokens: readonly BulkToken[],
): DocumentBulkPreviewRow => {
  const errors: string[] = []
  if (!expression) {
    errors.push('Шаблон має містити унікальні змінні.')
  }
  const match = expression?.exec(fileName) ?? null
  if (!match) {
    errors.push('Назва файлу не відповідає шаблону.')
  }

  const values: Partial<Record<BulkToken, string>> = {}
  if (match) {
    tokens.forEach((token, index) => {
      const value = match[index + 1]?.trim()
      if (value !== undefined) {
        values[token] = value
      }
    })
  }

  const number = values.number?.slice(0, 35) ?? null
  const title = values.title?.slice(0, 400) ?? null
  if (values.number && values.number.length > 35) {
    errors.push('Номер документа перевищує 35 символів.')
  }
  if (values.title && values.title.length > 400) {
    errors.push('Назва документа перевищує 400 символів.')
  }

  return {
    position,
    fileName,
    number,
    title,
    session: values.session ?? null,
    convocation: values.convocation ?? null,
    publicationDate: parsedDate(values, errors),
    errors,
  }
}

/** Parses only filename metadata; uploaded objects remain untouched. */
export const previewDocumentBulkFilenames = (
  input: DocumentBulkPreviewInput,
): DocumentBulkPreview => {
  const compiled = compileTemplate(input.template)
  const rows = input.fileNames.map((fileName, position) =>
    previewRow(fileName, position, compiled.expression, compiled.tokens),
  )
  return {
    template: input.template,
    rows,
    canStart: rows.every((row) => row.errors.length === 0),
  }
}
