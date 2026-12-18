import { createHash } from 'node:crypto'
import {
  convertLegacyStaticPageHtml,
  InvalidImport,
} from '@dosvit/legacy-migration/municipality-archive'
import { sql } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'

export type Row = Record<string, unknown>
export type Database = Pick<NodePgDatabase, 'execute'>

export function idFor(...parts: unknown[]) {
  const hex = createHash('sha256').update(JSON.stringify(parts)).digest('hex')
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `5${hex.slice(13, 16)}`,
    `a${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join('-')
}
export const row = (value: unknown): Row =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Row)
    : {}
export const list = (value: unknown): Row[] =>
  Array.isArray(value) ? value.map(row) : []
export const text = (value: unknown, max = 300) =>
  typeof value === 'string' || typeof value === 'number'
    ? String(value).trim().slice(0, max).trim()
    : ''

export function translation(item: Row) {
  const translations = list(item.translations)
  return translations.find((t) => t.lang === 'uk') ?? translations[0] ?? item
}
export function label(item: Row, max = 200) {
  const tr = translation(item)
  return (
    text(tr.title, max) ||
    text(tr.label, max) ||
    text(tr.name, max) ||
    text(item.title, max) ||
    text(item.name, max) ||
    'Без назви'
  )
}
export function date(value: unknown) {
  const source = text(value)
  if (!source) return null
  const time = Date.parse(
    source.replace(' ', 'T') +
      (/^\d{4}-\d\d-\d\d[ T][\d:.]+$/u.test(source) ? 'Z' : ''),
  )
  return Number.isFinite(time) ? new Date(time).toISOString() : null
}
export const day = (value: unknown) => date(value)?.slice(0, 10) ?? null
export const order = (value: unknown) =>
  Math.max(0, Math.min(2147483647, Math.trunc(Number(value) || 0)))
export const enabled = (item: Row) =>
  !['INACTIVE', 'DRAFT', 'ARCHIVED', false, 0, '0'].includes(
    (item.display ?? item.status ?? item.isActive ?? item.active) as string,
  )
export const file = (item: unknown) => text(row(item).storedObjectId) || null
export function link(value: unknown) {
  const url = text(value, 2048)
  try {
    const parsed = new URL(url)
    if (
      ['https:', 'http:'].includes(parsed.protocol) &&
      !parsed.username &&
      !parsed.password &&
      parsed.href.length <= 2048
    )
      return parsed.href
  } catch {}
  return null
}
export function rich(value: unknown) {
  const body = text(value, 1000000)
  const identity = { entityType: 'Archive', legacyId: 'content', path: 'body' }
  try {
    return convertLegacyStaticPageHtml(body, identity)
  } catch {
    return convertLegacyStaticPageHtml(
      body
        .replace(/<[^>]*>/gu, ' ')
        .slice(0, 50000)
        .replaceAll('<', '&lt;'),
      identity,
    )
  }
}

// Table names are application constants. The archive supplies only bound JSON values.
export async function insertRows(
  db: Database,
  name: string,
  rows: Row[],
  reuse = false,
) {
  if (!rows.length) return
  const table = sql.identifier(name)
  const conflict = reuse ? sql`on conflict (id) do nothing` : sql.empty()
  await db.execute(
    sql`insert into ${table} select * from jsonb_populate_recordset(null::${table}, ${JSON.stringify(rows)}::jsonb) ${conflict}`,
  )
}

export class Records {
  readonly ids = new Map<string, Set<string>>()
  readonly slugs = new Set<string>()
  private readonly defaults = new Map<string, Row[]>()
  private readonly tables = new Map<string, Row[]>()
  private readonly children = new Map<string, Row[]>()
  constructor(
    readonly db: Database,
    readonly feature: string,
    readonly now: string,
  ) {}
  async *batches(collection: string) {
    let offset = -1
    while (true) {
      const result = await this.db.execute<{
        value: Row
        ordinal: number
      }>(sql`select ordinal,value from municipality_import_records
        where feature=${this.feature} and collection=${collection} and ordinal>${offset}
        order by ordinal limit 150`)
      const last = result.rows.at(-1)
      if (!last) return
      yield result.rows.map(({ value }) => value)
      offset = last.ordinal
    }
  }
  async mirrors(
    collection: string,
    feature: string,
    model: string,
    available: Set<string>,
  ) {
    const ids = new Map<unknown, string>()
    await this.each(collection, (item) => {
      const id = idFor(feature, model, item.entityId)
      if (available.has(id)) ids.set(item.id, id)
    })
    return (references: unknown) => [
      ...new Set(
        list(references)
          .map((ref) => ids.get(ref.id))
          .filter((id): id is string => Boolean(id)),
      ),
    ]
  }
  async each(collection: string, process: (item: Row, index: number) => void) {
    let index = 0
    for await (const rows of this.batches(collection)) {
      for (const item of rows) process(item, index++)
      await this.flush()
    }
  }
  async flush() {
    for (const [table, rows] of this.defaults)
      await insertRows(this.db, table, rows)
    this.defaults.clear()
    for (const group of [this.tables, this.children]) {
      for (const [table, rows] of group) await insertRows(this.db, table, rows)
      group.clear()
    }
  }
  add(table: string, value: Row, afterParents = false) {
    const group = afterParents ? this.children : this.tables
    const rows = group.get(table) ?? []
    rows.push(value)
    group.set(table, rows)
  }
  base(type: string, item: Row) {
    if (!text(item.id, 500))
      throw new InvalidImport(
        `Запис без ідентифікатора у модулі «${this.feature}».`,
      )
    const id = idFor(this.feature, type, item.id)
    const set = this.ids.get(type) ?? new Set<string>()
    set.add(id)
    this.ids.set(type, set)
    const created_at = date(item.createdAt) ?? this.now
    const updated_at = date(item.updatedAt) ?? created_at
    return {
      id,
      created_at,
      updated_at: updated_at < created_at ? created_at : updated_at,
    }
  }
  ref(type: string, reference: unknown) {
    const id = idFor(this.feature, type, row(reference).id)
    return this.ids.get(type)?.has(id) ? id : null
  }
  slug(type: string, item: Row, max = 160) {
    let slug = text(item.slug, max)
      .toLowerCase()
      .replace(/[^a-z0-9]+/gu, '-')
      .replace(/^-|-$/gu, '')
    if (!slug || this.slugs.has(`${type}:${slug}`))
      slug = idFor(this.feature, type, item.id)
    this.slugs.add(`${type}:${slug}`)
    return slug
  }
  async dictionary(type: string, table: string, extra: (item: Row) => Row) {
    await this.each(type, (item) =>
      this.add(table, { ...this.base(type, item), ...extra(item) }),
    )
  }
  required(type: string, reference: unknown, table: string, defaults: Row) {
    const id = this.ref(type, reference)
    if (id) return id
    const fallback = { id: '__unspecified' }
    const existing = this.ref(type, fallback)
    if (existing) return existing
    const base = this.base(type, fallback)
    this.defaults.set(table, [{ ...base, ...defaults }])
    return base.id
  }
}
