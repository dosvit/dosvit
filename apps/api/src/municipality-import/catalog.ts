import { genderEqualitySectionKeySchema } from '@dosvit/contracts/gender-equality'
import { linksColorTokenSchema, linksUrlSchema } from '@dosvit/contracts/links'
import { sql } from 'drizzle-orm'
import {
  date,
  enabled,
  file,
  idFor,
  label,
  link,
  list,
  order,
  type Records,
  rich,
  row,
  text,
  translation,
} from './records'

export async function services(
  data: Records,
  documents: Set<string>,
  enterprises: Set<string>,
) {
  const documentLinks = await data.mirrors(
    'DocumentsDocument',
    'documents',
    'Document',
    documents,
  )
  const providers = await data.mirrors(
    'EnterprisesRegistryEnterprise',
    'enterprises-registry',
    'Enterprise',
    enterprises,
  )
  const parents = new Map<string, unknown>()
  await data.each('Section', (item, index) => {
    const base = data.base('Section', item)
    const welcome = rich(translation(item).welcome)
    parents.set(base.id, item.parent)
    data.add('service_catalog_sections', {
      ...base,
      slug: data.slug('Section', item),
      title: label(item, 300),
      state: enabled(item) ? 'published' : 'draft',
      welcome_json: welcome.document,
      welcome_html: welcome.html,
      icon_key: Math.min(15, order(item.icon) || 1),
      sort_order: order(item.sort ?? index),
    })
  })
  for (const [id, parent] of parents) {
    const parentId = data.ref('Section', parent)
    if (parentId && parentId !== id)
      await data.db.execute(
        sql`update service_catalog_sections set parent_id=${parentId} where id=${id}`,
      )
  }
  await data.each('About', (item) => {
    const body = rich(translation(item).body)
    data.add('service_catalog_settings', {
      ...data.base('About', item),
      key: 'default',
      about_json: body.document,
      about_html: body.html,
    })
  })
  let incomplete = false
  await data.each('Service', (item, index) => {
    const section_id = data.ref('Section', item.section)
    if (!section_id) {
      incomplete = true
      return
    }
    const body = rich(item.body)
    const instructions = rich(item.howToGet)
    const refusal = rich(item.refusalGrounds)
    const base = data.base('Service', item)
    const url = link(item.externalUrl)
    data.add('citizen_services', {
      ...base,
      section_id,
      slug: data.slug('Service', item),
      state: enabled(item) ? 'published' : 'draft',
      kind: item.type === 'EXTERNAL' && url ? 'external' : 'internal',
      external_url: url,
      title: label(item, 150),
      sort_order: index,
      body_json: body.document,
      body_html: body.html,
      instructions_json: instructions.document,
      instructions_html: instructions.html,
      service_term: text(item.serviceTerm) || null,
      refusal_json: refusal.document,
      refusal_html: refusal.html,
      result_text: text(item.results) || null,
      map_url: link(item.map),
    })
    for (const [links, purpose] of [
      [item.documents, 'related'],
      [item.regulatedDocuments, 'rate-regulation'],
    ] as const) {
      documentLinks(links).forEach((document_id, sort_order) => {
        data.add('citizen_service_document_links', {
          ...base,
          service_id: base.id,
          document_id,
          purpose,
          sort_order,
        })
      })
    }
    providers(item.whereToGet).forEach((enterprise_id, sort_order) => {
      data.add('citizen_service_provider_links', {
        ...base,
        service_id: base.id,
        enterprise_id,
        sort_order,
      })
    })
    list(item.templates).forEach((asset, sort_order) => {
      const object_id = file(asset.file)
      if (object_id)
        data.add('citizen_service_templates', {
          ...base,
          id: idFor(base.id, 'file', sort_order),
          service_id: base.id,
          object_id,
          title: text(asset.title) || null,
          sort_order,
        })
    })
    list(item.rates).forEach((rate, sort_order) => {
      data.add('citizen_service_rates', {
        ...base,
        id: idFor(base.id, 'rate', sort_order),
        service_id: base.id,
        title: label(rate, 300),
        unit: text(rate.unit, 100) || '—',
        rate_text: text(rate.rate) || '—',
        note: text(rate.note, 500) || null,
        sort_order,
      })
    })
  })
  return incomplete
}
export async function surveys(data: Records, documents: Set<string>) {
  const documentLinks = await data.mirrors(
    'DocumentsDocument',
    'documents',
    'Document',
    documents,
  )
  await data.dictionary('Category', 'survey_categories', (item) => ({
    name: label(item),
    slug: data.slug('Category', item),
    is_active: enabled(item),
    revision: 1,
    archived_at: enabled(item) ? null : data.now,
  }))
  await data.each('About', (item) => {
    const body = rich(translation(item).body)
    data.add('survey_settings', {
      ...data.base('About', item),
      singleton: true,
      about_json: body.document,
      about_html: body.html,
      revision: 1,
    })
  })
  const questionOwners = new Map<string, string>()
  await data.each('Survey', (item) => {
    const base = data.base('Survey', item)
    const body = rich(item.description)
    const start = date(item.surveyStart)
    const end = date(item.surveyStop)
    const scheduled = start && end && start < end && item.status !== 'DRAFT'
    const lifecycle = scheduled
      ? end <= data.now || item.status === 'FINISHED'
        ? 'finished'
        : start > data.now
          ? 'scheduled'
          : 'active'
      : 'draft'
    data.add('surveys', {
      ...base,
      legacy_id: item.id,
      title: label(item, 100),
      description_json: body.document,
      description_html: body.html,
      category_id: data.required(
        'Category',
        item.category,
        'survey_categories',
        {
          name: 'Інше',
          slug: `category-${base.id}`,
          is_active: true,
          revision: 1,
        },
      ),
      lifecycle,
      visibility: enabled(item) ? 'public' : 'hidden',
      starts_at: scheduled ? start : null,
      ends_at: scheduled ? end : null,
      comments_enabled: Boolean(item.withComment),
      collects_demographics: Boolean(item.extraInfo),
      revision: 1,
      finished_at: lifecycle === 'finished' ? end : null,
    })
    for (const document_id of documentLinks(item.documents))
      data.add('survey_documents', { survey_id: base.id, document_id })
    list(item.files).forEach((asset, position) => {
      const object_id = file(asset.file)
      if (object_id)
        data.add('survey_attachments', {
          ...base,
          id: idFor(base.id, 'file', position),
          survey_id: base.id,
          object_id,
          title: text(asset.title) || null,
          position,
        })
    })
  })
  await data.each('Question', (item, position) => {
    const survey_id = data.ref('Survey', item.survey)
    if (!survey_id) return
    const base = data.base('Question', item)
    questionOwners.set(base.id, survey_id)
    const type =
      item.type === 'SINGLE'
        ? 'single'
        : item.type === 'MULTIPLE'
          ? 'multiple'
          : 'text'
    data.add('survey_questions', {
      ...base,
      survey_id,
      type,
      position,
      title: label(item, 500),
      minimum_selections: type === 'multiple' ? 1 : null,
      maximum_selections:
        type === 'multiple' ? Math.max(1, list(item.variants).length) : null,
      maximum_length: type === 'text' ? 5000 : null,
    })
  })
  await data.each('Variant', (item, position) => {
    const question_id = data.ref('Question', item.question)
    if (question_id)
      data.add('survey_variants', {
        ...data.base('Variant', item),
        question_id,
        survey_id: questionOwners.get(question_id),
        position,
        title: label(item, 300),
      })
  })
}

export async function landing(data: Records) {
  const contributions = new Map(
    [
      'documents.latest-documents',
      'news.latest-news',
      'services.latest-services',
      'calendar.latest-events',
      'links.external-links',
      'survey.latest-surveys',
      'participation-budget.participation-budget',
    ].map((key) => [key.split('.')[0], key]),
  )
  const seen = new Set<string>()
  let incomplete = false
  await data.each('Settings', (item) => {
    const base = data.base('Settings', item)
    const center = item.blazonPosition === 'CENTER'
    const welcome = text(item.welcomeMessage, 300)
    const video = text(item.video).match(
      /(?:^|youtu\.be\/|v=|embed\/)([A-Za-z0-9_-]{11})(?:$|[?&])/u,
    )?.[1]
    const size = (value: unknown) =>
      value === 'LARGE' ? 'large' : value === 'SMALL' ? 'small' : 'medium'
    data.add('landing_settings', {
      ...base,
      singleton: true,
      emblem_size:
        item.blazonSize === 'HIDDEN' ? 'hidden' : size(item.blazonSize),
      title_size: size(item.titleFontSize),
      emblem_alignment: center ? 'center' : 'left',
      identity_surface:
        item.blazonTitleView === 'SEPARATE' ? 'separate' : 'cover',
      informers_surface:
        item.blazonTitleView !== 'SEPARATE' && item.informersView === 'SEPARATE'
          ? 'separate'
          : 'cover',
      cover_mode:
        video && item.coverType === 'VIDEO'
          ? 'video'
          : item.coverType === 'SLIDER'
            ? 'slider'
            : 'single',
      cover_object_id: file(item.cover),
      show_community_head: !center && Boolean(item.displayHead),
      informer_size: size(item.informerSize),
      informer_cards_have_background: Boolean(item.informerWithCover),
      welcome_enabled: Boolean(item.displayWelcomeMessage && welcome),
      welcome_text: welcome || null,
      shortcut_corner: item.tilesCornerType === 'SHARP' ? 'sharp' : 'rounded',
      shortcut_shape:
        item.tilesSize === 'LARGE' && item.tilesShape === 'RECTANGULAR'
          ? 'rectangular'
          : 'square',
      shortcut_size: item.tilesSize === 'LARGE' ? 'large' : 'small',
      youtube_video_id: video,
    })
    list(row(item.gallery).items)
      .slice(0, 4)
      .forEach((asset, sort_order) => {
        const object_id = file(asset.image)
        if (object_id)
          data.add('landing_gallery_items', {
            ...base,
            id: idFor(base.id, sort_order),
            object_id,
            sort_order,
          })
      })
  })
  for (const type of ['Partner', 'Link', 'Tile', 'Widget', 'Informer']) {
    const items = []
    for await (const batch of data.batches(type)) items.push(...batch)
    items.sort((a, b) => order(a.order) - order(b.order))
    let sort_order = 0
    for (const item of items) {
      const key = text(item.applicationName, 63)
      const base = {
        ...data.base(type, item),
        sort_order,
        is_active: enabled(item),
      }
      const url = link(item.link)
      const tr = translation(item)
      if (type === 'Partner' && url && file(item.image))
        data.add('landing_partners', {
          ...base,
          url,
          logo_object_id: file(item.image),
          label: text(new URL(url).hostname, 200),
        })
      else if (type === 'Link' && url)
        data.add('landing_useful_links', {
          ...base,
          url,
          title: label(item, 100),
        })
      else if (type === 'Informer' && sort_order < 6 && text(tr.value, 6))
        data.add('landing_informers', {
          ...base,
          title: label(item, 70),
          description: text(tr.description, 90) || null,
          value: text(tr.value, 6),
        })
      else if (
        type === 'Widget' &&
        contributions.has(key) &&
        !seen.has(type + key)
      )
        data.add('landing_sections', {
          ...base,
          contribution_key: contributions.get(key),
        })
      else if (
        type === 'Tile' &&
        sort_order < 12 &&
        /^[a-z][a-z0-9-]*$/u.test(key) &&
        !seen.has(type + key)
      )
        data.add('landing_shortcuts', { ...base, feature_key: key })
      else {
        incomplete = true
        continue
      }
      seen.add(type + key)
      sort_order++
    }
    await data.flush()
  }
  return incomplete
}

export async function simpleModule(data: Records) {
  let incomplete = false
  const defaults = {
    key: 'default',
    revision: 1,
    created_at: data.now,
    updated_at: data.now,
  }
  switch (data.feature) {
    case 'links':
      await data.each('Link', (item) => {
        const url = linksUrlSchema.safeParse(link(item.url))
        if (!url.success) {
          incomplete = true
          return
        }
        data.add('links_external_links', {
          ...data.base('Link', item),
          label: label(item, 191),
          url: url.data,
          color_token:
            linksColorTokenSchema.safeParse(item.color).data ?? 'Blue',
          is_active: enabled(item),
        })
      })
      break
    case 'budget-simulator':
      await data.each('Iframe', (item) => {
        const path = text(item.slug).toLowerCase()
        if (/^[a-z0-9]([a-z0-9_-]{0,48}[a-z0-9])?$/u.test(path))
          data.add('budget_simulator_settings', {
            ...defaults,
            provider_path: path,
          })
        else incomplete = true
      })
      break
    case 'participation-budget':
      await data.each('Link', (item) => {
        const url = link(item.slug)
        if (url && /^https:\/\/[^/?#@]+\/$/u.test(url))
          data.add('participation_budget_settings', {
            ...defaults,
            provider_base_url: url,
          })
        else incomplete = true
      })
      break
    case 'gender-equality':
      await data.each('Article', (item) => {
        const key = genderEqualitySectionKeySchema.safeParse(item.type)
        if (!key.success) {
          incomplete = true
          return
        }
        const body = rich(item.body)
        data.add('gender_equality_sections', {
          ...defaults,
          key: key.data,
          body_json: body.document,
          body_html: body.html,
          is_published: enabled(item),
        })
      })
      break
    case 'broadcasts':
      await data.each('Video', (item) => {
        const video =
          text(item.videoId) ||
          text(item.url).match(
            /(?:youtu\.be\/|v=|embed\/)([A-Za-z0-9_-]{11})/u,
          )?.[1]
        if (!video || !/^[A-Za-z0-9_-]{11}$/u.test(video)) {
          incomplete = true
          return
        }
        const base = data.base('Video', item)
        data.add('broadcast_videos', {
          ...base,
          kind: item.type === 'SURVEILLANCE' ? 'surveillance' : 'board_meeting',
          state: enabled(item) ? 'published' : 'draft',
          title: label(item, 100),
          description: text(item.description) || null,
          duration_label: text(item.duration, 50) || null,
          youtube_video_id: video,
          event_at: date(item.publishedAt) ?? base.created_at,
          cover_object_id: file(item.cover),
        })
      })
      break
    default:
      return true
  }
  return incomplete
}
