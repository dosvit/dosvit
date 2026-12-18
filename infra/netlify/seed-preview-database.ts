/*
 * Seeds a Netlify deploy preview's database with the same fictional fleet the
 * repository runs locally.
 *
 * This is the build-time half of the preview: it provisions the platform and
 * the three tenant databases inside whatever Postgres `NETLIFY_DB_URL` points
 * at, migrates them, and writes the fixtures. Netlify gives each deploy
 * preview its own database branch, so resetting to the fixtures here affects
 * that branch alone.
 *
 * The work is delegated to the repository's own scripts rather than reimple-
 * mented, so a preview is seeded by the same code path as a developer's
 * machine and cannot quietly diverge from it. They read their configuration
 * from the environment at startup, which is why this runs them as child
 * processes over an overlay instead of importing them.
 *
 * Run under Bun, from the repository root.
 */
import { loadLocalDatabaseConfig } from '@dosvit/database/local-config'

import { createPreviewDatabaseEnvironment } from './preview-environment'

const environment = {
  ...process.env,
  ...createPreviewDatabaseEnvironment(process.env),
}
const config = loadLocalDatabaseConfig(environment)

console.info(
  `Seeding the preview fleet on ${config.host}:${config.port}/${config.admin.database} (TLS: ${config.sslMode})`,
)

const run = async (script: string): Promise<void> => {
  const child = Bun.spawn(['bun', 'run', script], {
    cwd: import.meta.dir.replace(/\/infra\/netlify$/u, ''),
    env: environment,
    stderr: 'inherit',
    stdout: 'inherit',
  })
  const exitCode = await child.exited
  if (exitCode !== 0) {
    throw new Error(`bun run ${script} exited with code ${exitCode}.`)
  }
}

/*
 * Bootstrap, then reset, then seed.
 *
 * The reset is what the browser regression runs, and it connects to the
 * platform database as the platform role — neither of which exists on a
 * database branch that has never held a fleet. Provisioning first costs a few
 * seconds and makes the sequence correct whether the branch arrived empty or
 * carrying a copy of an older deploy's data.
 */
await run('db:bootstrap')
await run('db:reset:test')
await run('db:seed:test')

console.info('Preview fleet seeded.')
