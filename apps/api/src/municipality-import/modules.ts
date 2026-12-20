import { sql } from 'drizzle-orm'
import { landing, services, simpleModule, surveys } from './catalog'
import { civic, economicProfile } from './civic'
import { calendar, documents, news, pages, projects } from './content'
import { budget, spending, tenders } from './finance'
import { enterprises, jobs, structure } from './organizations'
import { type Database, Records } from './records'

// Parent modules precede dependants. Clear in reverse order, then populate
// in dependency order. Child tables with ON DELETE CASCADE follow the parent.
const targets: Record<string, string[]> = {
  'community-structure': ['community_structure_units'],
  documents: [
    'document_relations',
    'document_archive_files',
    'document_archive_directories',
    'document_archives',
    'documents',
    'document_sessions',
    'document_convocations',
    'document_types',
    'document_statuses',
    'document_categories',
    'document_keywords',
    'document_tags',
  ],
  'enterprises-registry': [
    'enterprises',
    'enterprise_sectors',
    'enterprise_ownership_types',
  ],
  news: ['news_articles', 'news_categories', 'news_tags'],
  calendar: ['calendar_events', 'calendar_event_types', 'calendar_event_tags'],
  broadcasts: ['broadcast_videos', 'broadcast_about_sections'],
  'static-pages': ['static_pages', 'static_page_groups'],
  'invest-projects': [
    'investment_projects',
    'investment_project_tags',
    'investment_project_funding_sources',
    'investment_project_categories',
  ],
  links: ['links_external_links'],
  landing: [
    'landing_settings',
    'landing_shortcuts',
    'landing_sections',
    'landing_useful_links',
    'landing_partners',
    'landing_gallery_items',
    'landing_informers',
  ],
  'budget-simulator': ['budget_simulator_settings'],
  'participation-budget': ['participation_budget_settings'],
  'gender-equality': ['gender_equality_sections', 'gender_equality_settings'],
  services: [
    'citizen_services',
    'service_catalog_sections',
    'service_catalog_settings',
  ],
  jobs: [
    'job_applications',
    'job_reminders',
    'job_vacancies',
    'job_categories',
  ],
  survey: [
    'survey_answers',
    'survey_comments',
    'survey_submissions',
    'survey_documents',
    'surveys',
    'survey_categories',
    'survey_settings',
  ],
  appeals: [],
  petitions: ['petition_help'],
  // Consultations link to acts, which require an existing author and initiator.
  'public-discussions': [
    'public_discussion_consultations',
    'public_discussion_acts',
  ],
  'economic-profile': [],
  'e-data-spending': [
    'e_data_spending_transactions',
    'e_data_spending_contracts',
    'e_data_spending_import_checkpoints',
    'e_data_spending_import_runs',
    'e_data_spending_settings',
  ],
  'prozorro-tenders': [
    'prozorro_tenders',
    'prozorro_tender_import_runs',
    'prozorro_tender_settings',
  ],
  'open-budget': [
    'open_budget_values',
    'open_budget_periods',
    'open_budget_entries',
    'open_budget_classifiers',
    'open_budget_settings',
    'open_budget_attachments',
  ],
}

export async function projectModules(
  db: Database,
  keys: string[],
  now: string,
  territories: readonly { id: string; name: string }[],
  progress: (update: { stage: string; feature: string }) => void,
) {
  const included = Object.keys(targets).filter((key) => keys.includes(key))
  // Retain the assignment snapshot on live submissions when replacing its
  // source directory. The old assignee may not exist in the new directory.
  for (const [key, field] of [
    ['community-structure', 'responsible_community_unit_id'],
    ['enterprises-registry', 'responsible_enterprise_id'],
  ] as const) {
    if (!included.includes(key)) continue
    const reference = sql.identifier(field)
    for (const table of ['appeals', 'petitions']) {
      await db.execute(sql`update ${sql.identifier(table)}
        set responsible_is_historical = true, ${reference} = null
        where ${reference} is not null`)
    }
  }
  for (const key of [...included].reverse()) {
    if (key === 'economic-profile') {
      await db.execute(
        sql`delete from economic_profile_assets where section_key in ('general','description')`,
      )
      await db.execute(
        sql`delete from economic_profile_sections where key in ('general','description')`,
      )
    }
    if (key === 'documents') {
      // A municipality can export documents without the related modules.
      // Clear dangling links without deleting the other modules' records.
      if (!included.includes('broadcasts'))
        await db.execute(sql`update broadcast_videos set session_id=null, convocation_id=null
          where session_id is not null or convocation_id is not null`)
      if (!included.includes('calendar'))
        await db.execute(
          sql`update calendar_events set document_tag_id=null where document_tag_id is not null`,
        )
      if (!included.includes('services')) {
        await db.execute(
          sql`update service_catalog_sections set document_tag_id=null where document_tag_id is not null`,
        )
        await db.execute(sql`delete from citizen_service_document_links`)
      }
      if (!included.includes('survey'))
        await db.execute(sql`delete from survey_documents`)
      if (!included.includes('news'))
        await db.execute(sql`delete from news_article_documents`)
      await db.execute(
        sql`delete from document_bulk_rows where document_id is not null`,
      )
      await db.execute(sql`delete from appeal_settings_documents`)
      await db.execute(sql`delete from petition_settings_documents`)
      await db.execute(sql`delete from public_discussion_act_documents`)
    }
    if (key === 'news')
      await db.execute(sql`delete from petition_settings_news`)
    if (key === 'community-structure')
      await db.execute(
        sql`update community_structure_units set parent_id=null,manager_id=null`,
      )
    // Delete the entire service tree in one statement. Publishing a child
    // without an icon as a temporary root violates the catalog constraint.
    for (const table of targets[key] ?? [])
      await db.execute(sql`delete from ${sql.identifier(table)}`)
  }
  const retained = new Set(keys.filter((key) => !included.includes(key)))
  const units = new Set<string>()
  const documentIds = new Set<string>()
  const companies = new Set<string>()
  for (const feature of included) {
    progress({ stage: 'apply', feature })
    const data = new Records(db, feature, now)
    let partial = false
    switch (feature) {
      case 'appeals':
      case 'petitions':
      case 'public-discussions':
        await civic(data)
        partial = true
        break
      case 'economic-profile':
        await economicProfile(data)
        partial = true
        break
      case 'community-structure':
        await structure(data)
        for (const id of data.ids.get('Unit') ?? []) units.add(id)
        break
      case 'documents':
        await documents(data, units)
        for (const id of data.ids.get('Document') ?? []) documentIds.add(id)
        break
      case 'enterprises-registry':
        partial = await enterprises(data, territories, documentIds)
        for (const id of data.ids.get('Enterprise') ?? []) companies.add(id)
        break
      case 'news':
        await news(data, documentIds)
        break
      case 'static-pages':
        await pages(data)
        break
      case 'calendar':
        await calendar(data)
        break
      case 'invest-projects':
        await projects(data)
        break
      case 'landing':
        partial = await landing(data)
        break
      case 'services':
        partial = await services(data, documentIds, companies)
        break
      case 'jobs':
        partial = await jobs(data, units, companies)
        break
      case 'survey':
        await surveys(data, documentIds)
        break
      case 'e-data-spending':
        partial = await spending(data)
        break
      case 'prozorro-tenders':
        partial = await tenders(data)
        break
      case 'open-budget':
        partial = await budget(data)
        break
      default:
        partial = await simpleModule(data)
    }
    if (feature === 'survey' || feature === 'jobs') {
      const anonymous = await db.execute(
        sql`select 1 from municipality_import_records where feature=${feature} and collection in ('Response','Comment','Like','Resume') limit 1`,
      )
      if (anonymous.rows.length) partial = true
    }
    if (partial) retained.add(feature)
  }
  return [...retained]
}
