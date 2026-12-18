import {
  date,
  day,
  enabled,
  file,
  idFor,
  label,
  link,
  list,
  order,
  type Records,
  type Row,
  rich,
  row,
  text,
  translation,
} from './records'

export async function documents(data: Records, units: Set<string>) {
  const dictionary = (item: Row) => ({
    title: label(item),
    is_active: enabled(item),
    sort_order: order(item.sort),
  })
  await data.dictionary('Type', 'document_types', dictionary)
  await data.dictionary('Status', 'document_statuses', dictionary)
  await data.dictionary('Category', 'document_categories', dictionary)
  await data.dictionary('Tag', 'document_tags', dictionary)
  await data.dictionary('Keyword', 'document_keywords', dictionary)
  await data.dictionary('Convocation', 'document_convocations', dictionary)
  await data.dictionary('Session', 'document_sessions', (item) => ({
    ...dictionary(item),
    convocation_id: data.ref('Convocation', item.convocation),
  }))
  const defaults = { title: 'Без категорії', is_active: true, sort_order: 0 }
  const responsibleUnits = new Map<unknown, unknown>()
  await data.each('CcStructureUnit', (item) =>
    responsibleUnits.set(item.id, item.entityId),
  )
  await data.each('Document', (item) => {
    const base = data.base('Document', item)
    const accepted = day(item.acceptedAt)
    const expires = day(item.expiresAt)
    const unit = idFor(
      'community-structure',
      'Unit',
      row(item.responsable).entityId ??
        responsibleUnits.get(row(item.responsable).id) ??
        item.responsableId,
    )
    data.add('documents', {
      ...base,
      title: label(item, 400),
      number: text(item.no, 35) || null,
      type_id: data.required('Type', item.type, 'document_types', defaults),
      business_status_id: data.required(
        'Status',
        item.status,
        'document_statuses',
        defaults,
      ),
      category_id: data.ref('Category', item.category),
      session_id: data.ref('Session', item.sessionRel),
      convocation_id: data.ref('Convocation', item.convocationRel),
      responsible_unit_id: units.has(unit) ? unit : null,
      state: enabled(item) ? 'published' : 'draft',
      publication_date: day(item.publishedAt) ?? day(base.created_at),
      accepted_on: accepted,
      expires_on: accepted && expires && expires < accepted ? null : expires,
    })
    const seen = new Set<string>()
    const attachments = [
      { file: item.file, id: 'main' },
      ...list(item.attachments),
    ]
    attachments.forEach((attachment, index) => {
      const object = file(attachment.file)
      if (!attachment.file || (object && seen.has(object))) return
      if (object) seen.add(object)
      data.add('document_attachments', {
        ...base,
        id: idFor(base.id, 'attachment', index),
        document_id: base.id,
        stored_object_id: object,
        role: index ? 'attachment' : 'main',
        title: index ? text(translation(attachment).title, 400) || null : null,
        sort_order: index,
      })
    })
    for (const ref of list(item.tags)) {
      const tag_id = data.ref('Tag', ref)
      if (tag_id)
        data.add('document_tag_links', { document_id: base.id, tag_id })
    }
    for (const ref of list(item.keywords)) {
      const keyword_id = data.ref('Keyword', ref)
      if (keyword_id)
        data.add('document_keyword_links', { document_id: base.id, keyword_id })
    }
  })
  await data.each('Archive', (item) => {
    const base = data.base('Archive', item)
    const year = order(item.year)
    data.add('document_archives', {
      ...base,
      slug: data.slug('Archive', item),
      title: label(item, 400),
      year: year >= 1900 && year <= 2200 ? year : null,
      state: enabled(item) ? 'published' : 'draft',
      sort_order: order(item.order),
    })
    const files = new Set<string>()
    const folders = new Set<string>()
    const addFile = (
      attachment: unknown,
      index: number,
      directory_id: string | null,
    ) => {
      const object = file(attachment)
      if (!attachment || (object && files.has(object))) return
      if (object) files.add(object)
      data.add(
        'document_archive_files',
        {
          ...base,
          id: idFor(base.id, 'archive', directory_id, index),
          archive_id: base.id,
          directory_id,
          stored_object_id: object,
          sort_order: index,
        },
        true,
      )
    }
    const addDirectory = (folder: Row, parent_id: string | null) => {
      const id = idFor(base.id, 'directory', folder.id)
      if (folders.has(id)) return
      folders.add(id)
      data.add('document_archive_directories', {
        ...base,
        id,
        archive_id: base.id,
        parent_id,
        sort_order: order(folder.order),
      })
      for (const child of list(folder.directories)) addDirectory(child, id)
      list(folder.files).forEach((asset, index) => {
        addFile(asset, index, id)
      })
    }
    for (const folder of list(item.directories)) addDirectory(folder, null)
    list(item.attachments).forEach((attachment, index) => {
      addFile(attachment.file, index, null)
    })
  })
  await data.each('Document', (item) => {
    const source = data.ref('Document', item)
    for (const ref of list(item.related)) {
      const target = data.ref('Document', ref)
      if (target && source !== target)
        data.add('document_relations', {
          source_document_id: source,
          target_document_id: target,
        })
    }
  })
}

export async function news(data: Records, documentIds: Set<string>) {
  await data.dictionary('Type', 'news_categories', (item) => ({
    label: label(item),
    slug: data.slug('Type', item),
    is_active: enabled(item),
    description: text(translation(item).description, 5000) || null,
  }))
  await data.dictionary('Tag', 'news_tags', (item) => ({
    label: label(item),
    slug: data.slug('Tag', item),
  }))
  const mirrors = new Map<unknown, unknown>()
  await data.each('DocumentsDocument', (item) =>
    mirrors.set(item.id, item.entityId),
  )
  let pinned = false
  await data.each('Article', (item) => {
    const base = data.base('Article', item)
    const tr = translation(item)
    const body = rich(tr.body)
    const pin = Boolean(item.isPin) && !pinned && enabled(item)
    pinned ||= pin
    data.add('news_articles', {
      ...base,
      slug: data.slug('Article', item),
      title: label(item, 300),
      teaser: text(tr.teaser, 600) || label(item, 300),
      category_id: data.required('Type', item.type, 'news_categories', {
        label: 'Без категорії',
        slug: `category-${base.id}`,
        is_active: true,
      }),
      body: body.document,
      body_html: body.html,
      cover_object_id: file(item.mainImage),
      state: enabled(item) ? 'published' : 'draft',
      published_at: date(item.publishedAt) ?? base.created_at,
      is_pinned: pin,
      is_highlighted: !pin && Boolean(item.isHighlighted),
    })
    for (const ref of list(item.tags)) {
      const tag_id = data.ref('Tag', ref)
      if (tag_id) data.add('news_article_tags', { article_id: base.id, tag_id })
    }
    for (const ref of list(item.documents)) {
      const document_id = idFor(
        'documents',
        'Document',
        mirrors.get(ref.id) ?? ref.entityId ?? ref.id,
      )
      if (documentIds.has(document_id))
        data.add('news_article_documents', { article_id: base.id, document_id })
    }
    gallery(data, 'news_article_gallery_items', item, base)
  })
}

function gallery(
  data: Records,
  table: string,
  item: Row,
  base: { id: string; created_at: string; updated_at: string },
) {
  const seen = new Set<string>()
  list(row(item.gallery).items).forEach((image, index) => {
    const object = file(image.image)
    if (!object || seen.has(object)) return
    seen.add(object)
    data.add(table, {
      ...base,
      id: idFor(base.id, 'gallery', index),
      article_id: base.id,
      event_id: base.id,
      project_id: base.id,
      object_id: object,
      caption: text(translation(image).title) || null,
      sort_order: index,
      position: index,
    })
  })
}

export async function pages(data: Records) {
  await data.dictionary('Group', 'static_page_groups', (item) => ({
    title: label(item),
    slug: data.slug('Group', item, 120),
    is_active: enabled(item),
    sort: order(item.sort),
  }))
  await data.each('StaticPage', (item) => {
    const base = data.base('StaticPage', item)
    const body = rich(translation(item).body)
    data.add('static_pages', {
      ...base,
      group_id: data.ref('Group', item.group),
      title: label(item),
      slug: data.slug('StaticPage', item, 120),
      body: body.document,
      body_html: body.html,
      state: enabled(item) ? 'published' : 'draft',
      published_at: date(item.publishedAt) ?? base.created_at,
      in_menu: Boolean(item.inMenu),
      sort: order(item.sort),
    })
    for (const [table, items] of [
      ['static_page_documents', list(item.documents)],
      ['static_page_gallery_items', list(row(item.gallery).items)],
    ] as const) {
      items.forEach((asset, index) => {
        const object = file(asset.file ?? asset.image)
        if (!object) return
        data.add(table, {
          ...base,
          id: idFor(base.id, table, index),
          page_id: base.id,
          stored_object_id: object,
          sort: index,
          title: text(translation(asset).title, 400) || null,
          alt_text: text(translation(asset).title, 400) || null,
        })
      })
    }
  })
}

export async function calendar(data: Records) {
  const dictionary = (type: string) => (item: Row) => ({
    label: label(item, 100),
    slug: data.slug(type, item),
    is_active: enabled(item),
    color: '#386ba4',
  })
  await data.dictionary('Type', 'calendar_event_types', dictionary('Type'))
  await data.dictionary('Tag', 'calendar_event_tags', dictionary('Tag'))
  await data.each('Event', (item) => {
    const base = data.base('Event', item)
    const body = rich(item.description)
    const start = date(item.startDate) ?? base.created_at
    const end = date(item.endDate) ?? start
    data.add('calendar_events', {
      ...base,
      slug: data.slug('Event', item),
      title: label(item, 100),
      state: enabled(item) ? 'published' : 'draft',
      start_at: start,
      end_at: end < start ? start : end,
      sort_order: order(item.sort),
      type_id: data.required('Type', item.type, 'calendar_event_types', {
        label: 'Інше',
        slug: `type-${base.id}`,
        is_active: true,
        color: '#386ba4',
      }),
      registration_url: link(item.signupForm),
      body_json: body.document,
      body_html: body.html,
      cover_object_id: file(item.photo),
    })
    for (const ref of list(item.tags)) {
      const tag_id = data.ref('Tag', ref)
      if (tag_id)
        data.add('calendar_event_tag_links', { event_id: base.id, tag_id })
    }
    list(item.attachments).forEach((asset, index) => {
      if (file(asset.file))
        data.add('calendar_event_attachments', {
          ...base,
          id: idFor(base.id, 'file', index),
          event_id: base.id,
          object_id: file(asset.file),
          title: text(asset.title) || null,
          sort_order: index,
        })
    })
    gallery(data, 'calendar_event_gallery_items', item, base)
  })
}

export async function projects(data: Records) {
  await data.dictionary(
    'Category',
    'investment_project_categories',
    (item) => ({
      name: label(item),
      slug: data.slug('Category', item),
      is_active: enabled(item),
      revision: 1,
    }),
  )
  await data.dictionary(
    'Funding',
    'investment_project_funding_sources',
    (item) => ({ name: label(item), is_active: true, revision: 1 }),
  )
  await data.dictionary('Tag', 'investment_project_tags', (item) => ({
    name: label(item),
    revision: 1,
  }))
  await data.each('Project', (item) => {
    const base = data.base('Project', item)
    const tr = translation(item)
    const body = rich(tr.description)
    const steps = rich(tr.keySteps)
    const creation = day(item.creationDate)
    const implementation = day(item.implementationDate)
    const completion = day(item.completionDate)
    data.add('investment_projects', {
      ...base,
      slug: data.slug('Project', item),
      project_number: text(item.no, 20) || null,
      title: label(item, 100),
      introduction: text(tr.introduction, 100) || null,
      description_json: body.document,
      description_html: body.html,
      key_steps_json: steps.document,
      key_steps_html: steps.html,
      category_id: data.required(
        'Category',
        item.category,
        'investment_project_categories',
        {
          name: 'Інше',
          slug: `category-${base.id}`,
          is_active: true,
          revision: 1,
        },
      ),
      funding_source_id: data.ref('Funding', item.fundingSource),
      budget_amount: order(item.budget),
      profitability_percent: order(item.profitability),
      payback_months: order(item.returnTerm),
      author: text(item.author) || null,
      creation_on: creation,
      implementation_on:
        implementation && implementation >= (creation ?? '')
          ? implementation
          : null,
      completion_on:
        completion &&
        completion >= (implementation ?? '') &&
        completion >= (creation ?? '')
          ? completion
          : null,
      lifecycle: enabled(item) ? 'published' : 'draft',
      cover_object_id: file(item.mainImage),
      revision: 1,
    })
    list(item.documents).forEach((asset, index) => {
      if (file(asset.file))
        data.add('investment_project_documents', {
          ...base,
          id: idFor(base.id, 'file', index),
          project_id: base.id,
          object_id: file(asset.file),
          title: label(asset, 300),
          position: index,
        })
    })
    gallery(data, 'investment_project_gallery_items', item, base)
    for (const ref of list(item.tags)) {
      const tag_id = data.ref('Tag', ref)
      if (tag_id)
        data.add('investment_project_project_tags', {
          project_id: base.id,
          tag_id,
        })
    }
  })
}
