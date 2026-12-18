import { sha256 } from './transfer-model'

type Row = Record<string, unknown>
type Reference = { type: string; id: string }
type Convocation = Reference & { title: string }
type Session = Reference & {
  title: string
  convocation: Convocation | null
  number?: number
}

const relationId = (value: unknown): string | undefined =>
  value &&
  typeof value === 'object' &&
  'id' in value &&
  typeof value.id === 'string'
    ? value.id
    : undefined

export const enrichDocumentRelations = (
  records: Record<string, Row[]>,
): void => {
  if (!records.Document) return
  const types = new Map<string, Row>()
  for (const row of records.Type ?? []) {
    if (typeof row.id !== 'string') continue
    const { documents: _documents, ...type } = row
    const translations = Array.isArray(type.translations)
      ? (type.translations as Row[])
      : []
    const title =
      translations.find((translation) => translation.lang === 'uk')?.title ??
      translations.find((translation) => typeof translation.title === 'string')
        ?.title ??
      null
    types.set(row.id, { ...type, type: 'Type', title })
  }

  const convocations = new Map<string, Convocation>()
  const byTitle = new Map<string, Convocation | null>()
  const sessions = new Map<string, Session>()
  records.Convocation ??= []
  records.Session ??= []
  const convocationRows = records.Convocation
  const sessionRows = records.Session
  for (const row of convocationRows) {
    if (typeof row.id !== 'string' || typeof row.title !== 'string') continue
    const value = { type: 'Convocation', id: row.id, title: row.title }
    convocations.set(value.id, value)
    const title = value.title.trim()
    byTitle.set(title, byTitle.has(title) ? null : value)
  }
  for (const row of sessionRows) {
    if (typeof row.id !== 'string' || typeof row.title !== 'string') continue
    sessions.set(row.id, {
      type: 'Session',
      id: row.id,
      title: row.title,
      convocation: convocations.get(relationId(row.convocation) ?? '') ?? null,
      ...(typeof row.number === 'number' ? { number: row.number } : {}),
    })
  }

  for (const document of records.Document) {
    document.type =
      types.get(relationId(document.type) ?? '') ?? document.type ?? null
    let session = sessions.get(relationId(document.sessionRel) ?? '') ?? null
    let convocation = session?.convocation ?? null
    const title =
      typeof document.convocation === 'string'
        ? document.convocation.trim()
        : ''
    if (!convocation && title) {
      const id = `scalar-convocation-${sha256(title)}`
      convocation = byTitle.get(title) ?? convocations.get(id) ?? null
      if (!convocation) {
        convocation = { type: 'Convocation', id, title }
        convocations.set(id, convocation)
        convocationRows.push({ id, title })
      }
    }
    if (
      !session &&
      typeof document.session === 'number' &&
      Number.isSafeInteger(document.session)
    ) {
      const number = document.session
      const id = `scalar-session-${sha256(JSON.stringify([convocation?.id ?? null, number]))}`
      session = sessions.get(id) ?? null
      if (!session) {
        session = {
          type: 'Session',
          id,
          title: String(number),
          number,
          convocation,
        }
        sessions.set(id, session)
        sessionRows.push({ id, title: session.title, number, convocation })
      }
    }
    document.sessionRel = session
    document.convocationRel = convocation
  }
}
