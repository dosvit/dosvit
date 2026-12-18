import { createHash } from 'node:crypto'
import { sql } from 'drizzle-orm'
import {
  date,
  day,
  file,
  idFor,
  label,
  list,
  type Records,
  type Row,
  rich,
  text,
  translation,
} from './records'

const checksum = (item: Row) =>
  createHash('sha256').update(JSON.stringify(item)).digest('hex')
const money = (value: unknown) =>
  /^\d+(\.\d+)?$/u.test(text(value)) ? text(value) : null
function owner(item: Row) {
  const enterprise = text(item.owner_type ?? item.ownerType)
    .toLowerCase()
    .includes('enterprise')
  const legacyId = item.owner_id ?? item.ownerId
  const kind = enterprise ? 'enterprise' : 'community-structure'
  const owner_id = enterprise
    ? idFor('enterprises-registry', 'Enterprise', legacyId)
    : idFor('community-structure', 'Unit', legacyId)
  const edrpou = text(
    item.edrpou ?? item.payer_edrpou ?? item.procuringEntityEDR,
    32,
  )
  return { kind, owner_id, edrpou, title: text(item.payer_name, 500) || edrpou }
}
export async function spending(data: Records) {
  const now = data.now
  await data.each('About', (item) => {
    const about = rich(translation(item).body)
    data.add('e_data_spending_settings', {
      singleton: true,
      about_json: about.document,
      about_html: about.html,
      revision: 1,
      created_at: now,
      updated_at: now,
    })
  })
  let incomplete = false
  for (const [collection, kind] of [
    ['Transaction', 'transaction'],
    ['Document', 'contract'],
  ] as const) {
    const run = idFor('spending', kind, now)
    const version = 'dosvit-municipality-transfer/v1'
    data.add('e_data_spending_import_runs', {
      id: run,
      idempotency_key: run,
      source_kind: kind,
      trigger: 'migration',
      scope_fingerprint: checksum({ run }),
      state: 'succeeded',
      started_at: now,
      finished_at: now,
      fetched: 0,
      accepted: 0,
      updated: 0,
      unchanged: 0,
      rejected: 0,
      adapter_contract_version: version,
    })
    await data.flush()
    const seen = new Set<string>()
    let fetched = 0
    await data.each(collection, (item) => {
      fetched++
      const source_id = text(item.transaction_id ?? item.documentId ?? item.id)
      const amount = money(item.amount)
      const reference = owner(item)
      if (!source_id || !reference.edrpou || !amount || seen.has(source_id)) {
        incomplete = true
        return
      }
      seen.add(source_id)
      const id = idFor(data.feature, kind, source_id)
      const common = {
        id,
        source_id,
        amount,
        currency: text(item.currency, 16) || 'UAH',
        source_hash: checksum(item),
        adapter_contract_version: version,
        first_fetched_at: now,
        last_seen_at: now,
        last_import_run_id: run,
        is_current: true,
      }
      const association = {
        ...reference,
        first_observed_at: now,
        last_observed_at: now,
      }
      if (kind === 'transaction') {
        data.add('e_data_spending_transactions', {
          ...common,
          document_number: text(item.doc_number, 500) || null,
          document_date: day(item.doc_date),
          transaction_date:
            date(item.trans_date) ?? date(item.createdAt) ?? now,
          payment_type: text(item.payment_type, 200) || null,
          source_name: text(item.source_name, 500) || null,
          payer_edrpou: reference.edrpou,
          payer_name: text(item.payer_name, 1000) || reference.edrpou,
          recipient_edrpou: text(item.recipt_edrpou, 32) || '—',
          recipient_name: text(item.recipt_name, 1000) || '—',
          payment_details: text(item.payment_details, 20000) || '—',
          additional_details: text(item.doc_add_attr, 20000) || null,
        })
        data.add('e_data_spending_transaction_owners', {
          ...association,
          transaction_id: id,
        })
      } else {
        data.add('e_data_spending_contracts', {
          ...common,
          disposer_edrpou: reference.edrpou,
          document_number: text(item.documentNumber, 500) || source_id,
          document_date: day(item.documentDate),
          signed_date: day(item.signDate),
          subject: text(item.subject, 20000) || '—',
          reason: text(item.reason, 20000) || null,
          contractors: list(item.contractors)
            .slice(0, 200)
            .map((c) => ({
              displayName: text(c.name, 1000) || '—',
              publishedIdentifier: text(c.identifier, 200) || null,
              sourceType: 'legacy',
            })),
        })
        data.add('e_data_spending_contract_owners', {
          ...association,
          contract_id: id,
        })
      }
    })
    await data.db.execute(
      sql`update e_data_spending_import_runs set fetched=${fetched},accepted=${seen.size},rejected=${fetched - seen.size} where id=${run}`,
    )
  }
  return incomplete
}

export async function tenders(data: Records) {
  const now = data.now
  const run = idFor('tenders', now)
  data.add('prozorro_tender_import_runs', {
    id: run,
    idempotency_key: run,
    state: 'succeeded',
    started_at: now,
    finished_at: now,
    discovered: 0,
    fetched: 0,
    created: 0,
    updated: 0,
    unchanged: 0,
    rejected: 0,
    retired: 0,
  })
  await data.flush()
  const seen = new Set<string>()
  let fetched = 0
  await data.each('TenderEntry', (item) => {
    fetched++
    const source_id = text(item.prozorroId, 200)
    const reference = owner(item)
    if (!source_id || !reference.edrpou || seen.has(source_id)) return
    seen.add(source_id)
    const id = idFor(data.feature, source_id)
    const tender_id = text(item.tenderID, 200) || source_id
    const status = text(item.status, 200) || 'unknown'
    const amount = money(item.valueAmount)
    data.add('prozorro_tenders', {
      id,
      source_id,
      tender_id,
      title: text(item.title, 4000) || tender_id,
      description: text(item.description, 20000) || null,
      procuring_entity_edrpou: reference.edrpou,
      status,
      status_group: status.startsWith('active')
        ? 'active'
        : status === 'complete'
          ? 'completed'
          : ['cancelled', 'unsuccessful'].includes(status)
            ? status
            : 'other',
      procurement_method: text(item.procurementMethod, 200) || 'unknown',
      procurement_method_type:
        text(item.procurementMethodType, 200) || 'unknown',
      number_of_bids: item.numberOfBids,
      published_at: date(item.date),
      source_modified_at:
        date(item.dateModified) ?? date(item.updatedAt) ?? now,
      value_amount: amount,
      value_currency: amount ? text(item.valueCurrency, 16) || 'UAH' : null,
      value_added_tax_included: amount ? item.valueAddedTaxIncluded : null,
      external_url: `https://prozorro.gov.ua/tender/${encodeURIComponent(tender_id)}`,
      source_payload_sha256: checksum(item),
      last_seen_import_run_id: run,
      last_seen_at: now,
      is_current: true,
    })
    data.add('prozorro_tender_owners', { ...reference, tender_id: id })
  })
  await data.db.execute(
    sql`update prozorro_tender_import_runs set discovered=${fetched},fetched=${fetched},created=${seen.size},rejected=${fetched - seen.size} where id=${run}`,
  )
  return fetched !== seen.size
}

export async function budget(data: Records) {
  await data.each('Settings', (item) => {
    const official = text(item.budgetId, 200)
    data.add('open_budget_settings', {
      ...data.base('Settings', item),
      singleton: true,
      mode: item.type === 'NEW' && official ? 'official' : 'local',
      official_budget_id: official || null,
      title_text: text(item.titleText, 200) || null,
      show_participation_budget: Boolean(item.showPB),
      revision: 1,
    })
  })
  const attachments = new Set<string>()
  await data.each('Attachment', (item) => {
    const stored_object_id = file(item.file)
    if (!stored_object_id || attachments.has(stored_object_id)) return
    data.add('open_budget_attachments', {
      ...data.base('Attachment', item),
      stored_object_id,
      sort: attachments.size,
    })
    attachments.add(stored_object_id)
  })
  await data.each('Classifier', (item, index) =>
    data.add('open_budget_classifiers', {
      ...data.base('Classifier', item),
      type: item.type === 'INCOME' ? 'income' : 'expenditure',
      name: translation(item).name || label(item),
      alias: text(translation(item).alias, 500) || null,
      is_default: Boolean(item.isDefault),
      is_total: Boolean(item.isTotalClassifier),
      is_profitable: Boolean(item.isProfitable),
      sort_order: index,
    }),
  )
  await data.each('Report', (item) => {
    const packed = Number(item.quarterId) - 1
    if (packed >= 0 && packed < 924)
      data.add('open_budget_periods', {
        ...data.base('Report', item),
        year: 1970 + Math.floor(packed / 4),
        quarter: (packed % 4) + 1,
        revision: 1,
      })
  })
  let incomplete = false
  await data.each('Entry', (item, index) => {
    const classifier_id = data.ref('Classifier', item.classifier)
    if (!classifier_id) {
      incomplete = true
      return
    }
    data.add('open_budget_entries', {
      ...data.base('Entry', item),
      classifier_id,
      code: text(item.code, 100) || null,
      name: label(item, 500),
      is_transfer: false,
      sort_order: index,
    })
  })
  const periods = new Map<unknown, string>()
  await data.each('Document', (item) => {
    const period = data.ref('Report', item.report)
    if (period) periods.set(item.id, period)
  })
  await data.each('DocumentEntry', (item) => {
    const period_id = periods.get((item.document as Row)?.id)
    const entry_id = data.ref('Entry', item.entry)
    if (!period_id || !entry_id) {
      incomplete = true
      return
    }
    data.add('open_budget_values', {
      period_id,
      entry_id,
      plan: money(item.plan) ?? 0,
      fact: money(item.fact) ?? 0,
    })
  })
  return incomplete
}
