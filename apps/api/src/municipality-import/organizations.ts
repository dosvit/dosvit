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
  type Row,
  rich,
  row,
  text,
  translation,
} from './records'

function activities(value: unknown) {
  return list(value)
    .map((item) => ({
      title: label(item),
      description: text(translation(item).description, 10000),
    }))
    .filter((item) => item.description)
}
function schedule(value: unknown) {
  return list(value)
    .map((item) => ({
      label: text(item.workingDays ?? item.dayOfWeek, 80),
      hours: text(
        Array.isArray(item.workingTime)
          ? item.workingTime.join(' – ')
          : item.workingTime,
        120,
      ),
    }))
    .filter((item) => item.hours && item.label)
}
export async function structure(data: Records) {
  const relations: Row[] = []
  await data.each('Unit', (item) => {
    const base = data.base('Unit', item)
    const tr = translation(item)
    const person = item.type === 'PERSON'
    const [family, ...given] = text(tr.name, 200).split(/\s+/u)
    const address = row(item.geoAddress)
    data.add('community_structure_units', {
      ...base,
      slug: data.slug('Unit', item, 120),
      kind: person ? 'person' : 'department',
      status: enabled(item) ? 'active' : 'inactive',
      display_in_structure: Boolean(item.displayInTree),
      sort_order: order(item.order),
      photo_object_id: file(item.photo),
      title: person ? null : label(item, 300),
      description: text(tr.description, 10000) || null,
      staff_label: text(tr.staffLabel, 200) || null,
      edrpou: /^\d{8}$/u.test(text(item.edrpou)) ? item.edrpou : null,
      family_name: person ? text(family, 100) || '—' : null,
      given_name: person ? text(given.join(' '), 100) || '—' : null,
      patronymic: person ? text(tr.patronymic, 100) || null : null,
      position: person ? text(tr.position) || '—' : null,
      office_status: person ? (item.resigned ? 'former' : 'current') : null,
      display_after_departure: Boolean(item.displayIfResigned),
      education: text(tr.education, 10000) || null,
      show_birth_date: false,
      activities: activities(item.activity),
      authorities: activities(item.authorities),
      phones: [],
      emails: [],
      websites: Array.isArray(item.websites)
        ? item.websites.map(link).filter(Boolean)
        : [],
      address:
        [address.city, address.street, address.building]
          .filter(Boolean)
          .join(', ') || null,
      schedule: schedule(item.scheduler),
    })
    relations.push({
      id: base.id,
      parent: item.managedBy,
      manager: person ? null : item.manager,
    })
    for (const group of ['files', 'reports']) {
      const seen = new Set<string>()
      list(item[group]).forEach((asset, index) => {
        const object = file(asset.file)
        if (!object || seen.has(object)) return
        seen.add(object)
        data.add(`community_structure_unit_${group}`, {
          ...base,
          id: idFor(base.id, group, index),
          unit_id: base.id,
          object_id: object,
          title: text(asset.title) || null,
          sort_order: index,
        })
      })
    }
  })
  const edges = relations.map((item) => ({
    id: item.id,
    parent: data.ref('Unit', item.parent),
    manager: data.ref('Unit', item.manager),
  }))
  await data.db.execute(sql`update community_structure_units u set parent_id=nullif(e.parent,u.id),manager_id=nullif(e.manager,u.id)
    from jsonb_to_recordset(${JSON.stringify(edges)}::jsonb) as e(id uuid,parent uuid,manager uuid) where u.id=e.id`)
}

export async function enterprises(
  data: Records,
  territories: readonly { id: string; name: string }[],
  documents: Set<string>,
) {
  const documentLinks = await data.mirrors(
    'DocumentsDocument',
    'documents',
    'Document',
    documents,
  )
  const names = new Set<string>()
  for (const [type, table] of [
    ['Branch', 'enterprise_sectors'],
    ['OwnType', 'enterprise_ownership_types'],
  ] as const) {
    await data.each(type, (item, index) => {
      const base = data.base(type, item)
      let title = label(item)
      if (names.has(type + title.toLowerCase()))
        title = `${text(title, 180)} ${index}`
      names.add(type + title.toLowerCase())
      data.add(table, {
        ...base,
        title,
        is_active: enabled(item),
        sort_order: index,
      })
    })
  }
  let missing = false
  await data.each('Enterprise', (item) => {
    const address = row(item.address)
    const location =
      territories.find((t) => t.name === address.city) ??
      (territories.length === 1 ? territories[0] : undefined)
    const latitude = Number(address.lat)
    const longitude = Number(address.lon)
    if (
      !location ||
      address.lat == null ||
      address.lon == null ||
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      Math.abs(latitude) > 90 ||
      Math.abs(longitude) > 180
    ) {
      missing = true
      return
    }
    const base = data.base('Enterprise', item)
    const tr = translation(item)
    const defaults = { title: 'Інше', is_active: true, sort_order: 0 }
    const property = text(item.propertyType).toLowerCase()
    data.add('enterprises', {
      ...base,
      slug: data.slug('Enterprise', item, 120),
      status: enabled(item) ? 'active' : 'inactive',
      sector_id: data.required(
        'Branch',
        item.branch,
        'enterprise_sectors',
        defaults,
      ),
      ownership_type_id: data.required(
        'OwnType',
        item.ownType,
        'enterprise_ownership_types',
        defaults,
      ),
      property_type: [
        'communal',
        'municipal',
        'cooperative',
        'private',
      ].includes(property)
        ? property
        : 'communal',
      edrpou: /^\d{8}$/u.test(text(item.edrpou)) ? item.edrpou : null,
      employee_count: item.employees == null ? null : order(item.employees),
      title: label(item, 300),
      manager_name: text(tr.manager) || null,
      description: text(tr.description, 20000) || null,
      phones: [],
      emails: [],
      website: link(item.site),
      territorial_unit_id: location.id,
      address_locality: text(address.city, 200) || location.name,
      address_street: text(address.street) || '—',
      address_building: text(address.building, 80) || '—',
      address_postcode: text(address.postcode, 20) || null,
      latitude,
      longitude,
      published_at: enabled(item) ? base.created_at : null,
    })
    const assets = [
      { object: file(item.photo), role: 'main-image' },
      ...list(item.gallery).map((asset) => ({
        object: file(asset.image ?? asset.file),
        role: 'gallery',
      })),
      ...list(item.files).map((asset) => ({
        object: file(asset.file),
        role: 'attachment',
      })),
    ]
    assets.forEach(({ role, object }, index) => {
      if (object)
        data.add('enterprise_assets', {
          ...base,
          id: idFor(base.id, role, index),
          enterprise_id: base.id,
          object_id: object,
          role,
          sort_order: index,
        })
    })
    schedule(item.schedule).forEach(({ label, hours }, index) => {
      data.add('enterprise_schedule_entries', {
        id: idFor(base.id, 'schedule', index),
        enterprise_id: base.id,
        label,
        working_hours: hours,
        sort_order: index,
      })
    })
    documentLinks(item.documents).forEach((document_id, index) => {
      data.add('enterprise_document_links', {
        ...base,
        id: idFor(base.id, 'document', index),
        enterprise_id: base.id,
        document_id,
        sort_order: index,
      })
    })
  })
  return missing
}

export async function jobs(
  data: Records,
  units: Set<string>,
  companies: Set<string>,
) {
  await data.dictionary('Category', 'job_categories', (item) => ({
    name: label(item),
    color: '#386ba4',
    is_active: true,
    revision: 1,
  }))
  let missing = false
  await data.each('Vacancy', (item) => {
    const unit = idFor('community-structure', 'Unit', item.unitId)
    const company = idFor('enterprises-registry', 'Enterprise', item.unitId)
    const category = data.ref('Category', item.category)
    if (
      !category ||
      (!units.has(unit) && !companies.has(company)) ||
      !order(item.salary)
    ) {
      missing = true
      return
    }
    const base = data.base('Vacancy', item)
    const experience = rich(item.experience)
    const knowledge = rich(item.legislationKnowledge)
    const close = date(item.documentsDeadline)
    const competition = date(item.competitionDateTime)
    const civil = text(item.jobCategory).toLowerCase()
    data.add('job_vacancies', {
      ...base,
      legacy_id: item.id,
      title: label(item, 300),
      state: enabled(item) ? 'published' : 'draft',
      category_id: category,
      owner_kind: units.has(unit) ? 'community-structure-unit' : 'enterprise',
      owner_community_unit_id: units.has(unit) ? unit : null,
      owner_enterprise_id: units.has(unit) ? null : company,
      education: text(item.education) || null,
      experience_json: experience.document,
      experience_html: experience.html,
      experience_text: experience.html.replace(/<[^>]+>/gu, ' '),
      language_proficiency: text(item.languageProficiency) || null,
      appointment_type:
        item.expirationType === 'FIXED_TERM' ? 'fixed-term' : 'indefinite',
      appointment_note: text(item.expirationNote, 200) || null,
      legislation_knowledge_json: knowledge.document,
      legislation_knowledge_html: knowledge.html,
      legislation_knowledge_text: knowledge.html.replace(/<[^>]+>/gu, ' '),
      employment_type:
        item.employmentType === 'PART_EMPLOYMENT' ? 'part-time' : 'full-time',
      civil_service_category: ['a', 'b', 'c'].includes(civil) ? civil : 'other',
      salary_amount: order(item.salary),
      salary_note: text(item.salaryNote) || null,
      applications_close_at: close,
      competition_at:
        competition && competition >= (close ?? '') ? competition : null,
      revision: 1,
    })
    for (const [field, kind] of [
      ['jobResponsibilities', 'responsibility'],
      ['documents', 'required-document'],
      ['additionalRequirements', 'additional-requirement'],
    ] as const) {
      const values = item[field]
      if (Array.isArray(values))
        values.forEach((entry, index) => {
          if (text(entry, 500))
            data.add('job_vacancy_requirements', {
              id: idFor(base.id, kind, index),
              vacancy_id: base.id,
              kind,
              text: text(entry, 500),
              position: index,
            })
        })
    }
  })
  return missing
}
