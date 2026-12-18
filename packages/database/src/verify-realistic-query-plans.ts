import { Client, escapeIdentifier } from 'pg'
import { z } from 'zod'

import {
  buildDatabaseUrl,
  type LocalDatabaseConfig,
  loadLocalDatabaseConfig,
} from './local-database-config'
import { loadTenantMigrationPlan } from './tenant-migration-plan'

const fixtureRowCount = 100_000
const loopbackHosts = new Set(['127.0.0.1', '::1', '[::1]', 'localhost'])

type PlanNode = {
  readonly 'Actual Rows': number
  readonly 'Index Name'?: string | undefined
  readonly 'Node Type': string
  readonly Plans?: readonly PlanNode[] | undefined
}

const planNodeSchema: z.ZodType<PlanNode> = z.lazy(() =>
  z
    .object({
      'Actual Rows': z.number().nonnegative(),
      'Index Name': z.string().optional(),
      'Node Type': z.string(),
      Plans: z.array(planNodeSchema).optional(),
    })
    .passthrough(),
)

const explainSchema = z
  .array(
    z
      .object({
        'Execution Time': z.number().nonnegative(),
        'Planning Time': z.number().nonnegative(),
        Plan: planNodeSchema,
      })
      .passthrough(),
  )
  .length(1)

export type QueryPlanSummary = {
  readonly executionMilliseconds: number
  readonly indexNames: readonly string[]
  readonly nodeTypes: readonly string[]
  readonly planningMilliseconds: number
  readonly returnedRows: number
}

export const assertLocalQueryPlanTarget = (
  config: LocalDatabaseConfig,
): void => {
  const source = config.testTenant
  const sourceIsRegistered = config.testTenants.some(
    (candidate) =>
      candidate.database === source.database &&
      candidate.owner === source.owner &&
      candidate.user === source.user,
  )
  if (
    !loopbackHosts.has(config.host.toLowerCase()) ||
    !sourceIsRegistered ||
    !source.database.startsWith('dosvit_test_')
  ) {
    throw new Error(
      'Query-plan proof is restricted to a registered loopback test municipality database.',
    )
  }
}

export const summarizeQueryPlan = (value: unknown): QueryPlanSummary => {
  const [explain] = explainSchema.parse(value)
  if (!explain) throw new Error('PostgreSQL returned no query plan.')
  const indexNames = new Set<string>()
  const nodeTypes = new Set<string>()
  const visit = (node: PlanNode): void => {
    nodeTypes.add(node['Node Type'])
    if (node['Index Name']) indexNames.add(node['Index Name'])
    for (const child of node.Plans ?? []) visit(child)
  }
  visit(explain.Plan)
  return {
    executionMilliseconds: explain['Execution Time'],
    indexNames: [...indexNames].sort(),
    nodeTypes: [...nodeTypes].sort(),
    planningMilliseconds: explain['Planning Time'],
    returnedRows: explain.Plan['Actual Rows'],
  }
}

const explain = async (
  client: Client,
  text: string,
  values: readonly unknown[] = [],
): Promise<QueryPlanSummary> => {
  const result = await client.query<{ readonly 'QUERY PLAN': unknown }>({
    text: `explain (analyze, buffers, format json) ${text}`,
    values: [...values],
  })
  return summarizeQueryPlan(result.rows[0]?.['QUERY PLAN'])
}

const requireIndex = (
  plan: QueryPlanSummary,
  expectedIndex: string,
  queryName: string,
): void => {
  if (plan.nodeTypes.includes('Seq Scan')) {
    throw new Error(`${queryName} used a sequential scan at realistic size.`)
  }
  if (plan.returnedRows !== 50) {
    throw new Error(`${queryName} did not return its full 50-row page.`)
  }
  if (!plan.indexNames.includes(expectedIndex)) {
    throw new Error(
      `${queryName} did not use its expected index ${expectedIndex}.`,
    )
  }
}

const loadCapacityIndexNames = async (
  client: Client,
): Promise<{
  readonly publicCatalogue: string
  readonly typeFilter: string
}> => {
  const result = await client.query<{
    readonly indexdef: string
    readonly indexname: string
  }>(`
    select indexname, indexdef
    from pg_indexes
    where schemaname like 'pg_temp_%'
      and tablename = 'query_plan_documents'
    order by indexname
  `)
  const normalized = result.rows.map((row) => ({
    ...row,
    indexdef: row.indexdef.replaceAll('"', ''),
  }))
  const publicCatalogue = normalized.find(({ indexdef }) =>
    indexdef.includes('(state, publication_date, id)'),
  )?.indexname
  const typeFilter = normalized.find(({ indexdef }) =>
    indexdef.includes('(state, type_id, id)'),
  )?.indexname
  if (!publicCatalogue || !typeFilter) {
    throw new Error(
      'Current tenant schema does not expose the required Documents capacity indexes.',
    )
  }
  return { publicCatalogue, typeFilter }
}

export const verifyRealisticQueryPlans = async (): Promise<void> => {
  const config = loadLocalDatabaseConfig()
  assertLocalQueryPlanTarget(config)
  const migrationClient = new Client({
    connectionString: buildDatabaseUrl(config, {
      ...config.admin,
      database: config.testTenant.database,
    }),
    application_name: 'dosvit-query-plan-migration-tail-proof',
    connectionTimeoutMillis: 5_000,
  })
  await migrationClient.connect()
  const expectedMigrationCount = loadTenantMigrationPlan().length
  let appliedMigrationCount: number
  try {
    const migrationResult = await migrationClient.query<{
      readonly count: string
    }>('select count(*)::text as count from drizzle.__drizzle_migrations')
    appliedMigrationCount = Number(migrationResult.rows[0]?.count)
  } finally {
    await migrationClient.end()
  }
  if (appliedMigrationCount !== expectedMigrationCount) {
    throw new Error(
      `Query-plan source is not at the current migration tail (${appliedMigrationCount}/${expectedMigrationCount}).`,
    )
  }

  const client = new Client({
    connectionString: buildDatabaseUrl(config, {
      ...config.admin,
      database: config.testTenant.database,
    }),
    application_name: 'dosvit-realistic-query-plan-proof',
    connectionTimeoutMillis: 5_000,
  })
  await client.connect()
  try {
    await client.query('begin')
    await client.query(
      `set local role ${escapeIdentifier(config.testTenant.owner)}`,
    )
    await client.query("set local statement_timeout = '60s'")
    await client.query(`
      create temporary table query_plan_documents
      (like public.documents including all)
      on commit drop
    `)
    await client.query({
      text: `
        insert into query_plan_documents (
          id, number, title, state, type_id, business_status_id,
          publication_date, created_at, updated_at, archived_at
        )
        select
          md5('dosvit-query-plan-document-' || sequence)::uuid,
          sequence::text,
          'Вигаданий документ для перевірки плану ' || sequence,
          case
            when sequence % 10 = 0 then 'archived'::document_lifecycle_state
            when sequence % 5 = 0 then 'draft'::document_lifecycle_state
            else 'published'::document_lifecycle_state
          end,
          md5('dosvit-query-plan-type-' || (sequence % 20))::uuid,
          md5('dosvit-query-plan-status-' || (sequence % 10))::uuid,
          date '2000-01-01' + (sequence % 9000)::integer,
          timestamptz '2026-01-01 00:00:00+00',
          timestamptz '2026-01-01 00:00:00+00',
          case when sequence % 10 = 0
            then timestamptz '2026-01-01 00:00:00+00'
            else null
          end
        from generate_series(1, $1::integer) sequence
      `,
      values: [fixtureRowCount],
    })
    await client.query('analyze query_plan_documents')
    const indexes = await loadCapacityIndexNames(client)
    const [publicCatalogue, typeFilter] = await Promise.all([
      explain(
        client,
        `select id, number, title, publication_date
         from query_plan_documents
         where state = 'published'
         order by publication_date desc, id desc
         limit 50`,
      ),
      explain(
        client,
        `select id, number, title
         from query_plan_documents
         where state = 'published' and type_id = $1::uuid
         order by id
         limit 50`,
        ['05f85c7f-d942-f1fd-78c7-9398e041ec67'],
      ),
    ])
    requireIndex(publicCatalogue, indexes.publicCatalogue, 'public catalogue')
    requireIndex(typeFilter, indexes.typeFilter, 'type filter')

    console.info(
      JSON.stringify({
        check: 'realistic-query-plans',
        fixtureRows: fixtureRowCount,
        migrationCount: appliedMigrationCount,
        queries: {
          publicCatalogue,
          typeFilter,
        },
      }),
    )
  } finally {
    try {
      await client.query('rollback')
    } finally {
      await client.end()
    }
  }
}

if (import.meta.main) await verifyRealisticQueryPlans()
