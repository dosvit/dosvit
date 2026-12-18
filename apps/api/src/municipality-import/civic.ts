import {
  economicProfileDescriptionPayloadSchema,
  economicProfileGeneralPayloadSchema,
} from '@dosvit/contracts/economic-profile'
import { transformEconomicProfileGeneral } from '@dosvit/legacy-migration/municipality-archive'
import { sql } from 'drizzle-orm'
import {
  enabled,
  label,
  type Records,
  type Row,
  rich,
  text,
  translation,
} from './records'

const color = (item: Row) => {
  const hex = text(item.color).toLowerCase()
  return /^#[0-9a-f]{6}$/u.test(hex) ? hex : '#386ba4'
}

// Submissions in the export have no actors or personal text. Preserve their
// metadata, but never assign them to the administrator running the import.
// Refresh dictionaries in place to preserve references from live submissions.
export async function civic(data: Records) {
  if (data.feature === 'public-discussions') {
    for (const [type, table] of [
      ['Category', 'public_discussion_categories'],
      ['Tag', 'public_discussion_tags'],
      ['Type', 'public_discussion_types'],
    ] as const) {
      const names = new Set<string>()
      const target = sql.identifier(table)
      for await (const batch of data.batches(type)) {
        for (const item of batch) {
          const base = data.base(type, item)
          const name = label(item)
          if (names.has(name.toLowerCase())) continue
          names.add(name.toLowerCase())
          await data.db.execute(sql`insert into ${target} (id,name,color,is_active,revision,created_at,updated_at)
            values (${base.id},${name},${color(item)},${enabled(item)},1,${base.created_at},${base.updated_at})
            on conflict (id) do update set name=excluded.name,color=excluded.color,is_active=excluded.is_active,updated_at=excluded.updated_at`)
        }
      }
    }
    return
  }
  const petitions = data.feature === 'petitions'
  const type = petitions ? 'Category' : 'Topic'
  const target = sql.identifier(
    petitions ? 'petition_categories' : 'appeal_topics',
  )
  let position = 0
  for await (const batch of data.batches(type)) {
    for (const item of batch) {
      const base = data.base(type, item)
      await data.db.execute(sql`insert into ${target} (id,code,label,color,is_active,position,revision,created_at,updated_at)
        values (${base.id},${`legacy-${base.id}`},${label(item)},${color(item)},${enabled(item)},${position++},1,${base.created_at},${base.updated_at})
        on conflict (id) do update set label=excluded.label,color=excluded.color,is_active=excluded.is_active,position=excluded.position,updated_at=excluded.updated_at`)
    }
  }
  if (petitions) {
    await data.each('Help', (item, index) => {
      if (index) return
      const body = rich(translation(item).body)
      const base = data.base('Help', item)
      data.add('petition_help', {
        ...base,
        singleton: true,
        content_json: body.document,
        content_html: body.html,
        version: base.id,
        effective_at: base.updated_at,
        revision: 1,
      })
    })
  }
}

export async function economicProfile(data: Records) {
  await data.each('General', (item, index) => {
    if (index) return
    const base = data.base('General', item)
    const content: Record<string, number> = {}
    for (const [key, value] of Object.entries(item)) {
      if (
        value != null &&
        value !== '' &&
        ['string', 'number'].includes(typeof value) &&
        Number.isFinite(Number(value)) &&
        Number(value) >= 0
      )
        content[key] = Number(value)
    }
    if (!content.foundationYear || content.foundationYear > 9999)
      delete content.foundationYear
    const general = economicProfileGeneralPayloadSchema.safeParse(
      transformEconomicProfileGeneral({
        sectionKey: 'general',
        sourceRoot: 'General',
        sourceRootId: String(item.id),
        sourceCreatedAt: null,
        sourceUpdatedAt: null,
        content,
      }),
    )
    const tr = translation(item)
    const body = (value: unknown) => (text(value) ? rich(value).document : null)
    const description = economicProfileDescriptionPayloadSchema.safeParse({
      kind: 'description',
      history: body(tr.historicBrief),
      location: body(tr.locationDescription),
      regionalSignificance: body(tr.regionalMeaning),
      traditions: [],
      timeline: [],
      brotherCities: [],
    })
    for (const result of [general, description]) {
      if (result.success)
        data.add('economic_profile_sections', {
          ...base,
          key: result.data.kind,
          payload_version: 1,
          payload: result.data,
          is_visible: true,
          revision: 1,
        })
    }
  })
}
