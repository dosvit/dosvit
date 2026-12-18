import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { z } from 'zod'

import {
  assertLocalDatabaseRestoreTarget,
  createLocalDatabaseRestoreInvocationId,
  type LocalDatabaseRestoreTarget,
  localDatabaseRestoreScratchName,
  runLocalDatabaseBackupRestore,
} from './database-backup-restore'
import { loadLocalDatabaseConfig } from './local-database-config'
import {
  platformMigrationsFolder,
  tenantMigrationsFolder,
} from './migration-paths'

const migrationJournalSchema = z.object({
  entries: z.array(z.object({ tag: z.string().min(1) })),
})

const migrationCount = (folder: string): number =>
  migrationJournalSchema.parse(
    JSON.parse(readFileSync(join(folder, 'meta/_journal.json'), 'utf8')),
  ).entries.length

export const tenantRuntimeRestoreWriteProbe = `
  do $dosvit_restore_probe$
  declare
    probe_id uuid := gen_random_uuid();
    affected integer;
  begin
    insert into public.dosvit_tenant_identity (
      municipality_id, database_name, created_at, updated_at
    ) values (probe_id, current_database(), clock_timestamp(), clock_timestamp());
    get diagnostics affected = row_count;
    if affected <> 1 then raise exception 'tenant insert probe failed'; end if;

    update public.dosvit_tenant_identity
    set updated_at = clock_timestamp()
    where municipality_id = probe_id;
    get diagnostics affected = row_count;
    if affected <> 1 then raise exception 'tenant update probe failed'; end if;

    delete from public.dosvit_tenant_identity where municipality_id = probe_id;
    get diagnostics affected = row_count;
    if affected <> 1 then raise exception 'tenant delete probe failed'; end if;
  end
  $dosvit_restore_probe$
`

const platformRuntimeRestoreWriteProbe = `
  do $dosvit_restore_probe$
  declare
    probe_id uuid := gen_random_uuid();
    probe_key text := 'restore-probe-' || replace(probe_id::text, '-', '');
    affected integer;
  begin
    insert into public.municipalities (
      id, key, name, short_name, region_name, timezone, theme,
      default_feature_key, menu_enabled, is_test, created_at, updated_at
    ) values (
      probe_id, probe_key, 'Restore probe', 'Probe', 'Probe', 'Europe/Kyiv',
      'slate', 'municipality-profile', false, true,
      clock_timestamp(), clock_timestamp()
    );
    get diagnostics affected = row_count;
    if affected <> 1 then raise exception 'platform insert probe failed'; end if;

    update public.municipalities
    set short_name = 'Updated probe'
    where id = probe_id;
    get diagnostics affected = row_count;
    if affected <> 1 then raise exception 'platform update probe failed'; end if;

    delete from public.municipalities where id = probe_id;
    get diagnostics affected = row_count;
    if affected <> 1 then raise exception 'platform delete probe failed'; end if;
  end
  $dosvit_restore_probe$
`

export const localMunicipalityRestoreTarget = (
  config: ReturnType<typeof loadLocalDatabaseConfig>,
  invocationId = createLocalDatabaseRestoreInvocationId(),
): LocalDatabaseRestoreTarget => {
  const kind = 'municipality' as const
  return {
    check: 'municipality-backup-restore',
    expectedMigrationCount: migrationCount(tenantMigrationsFolder),
    invocationId,
    kind,
    runtimeProbe: {
      expectedRows: 1,
      readText: 'select municipality_id from public.dosvit_tenant_identity',
      writeText: tenantRuntimeRestoreWriteProbe,
    },
    scratchDatabase: localDatabaseRestoreScratchName(kind, invocationId),
    source: config.testTenant,
  }
}

const platformTarget = (
  config: ReturnType<typeof loadLocalDatabaseConfig>,
  invocationId = createLocalDatabaseRestoreInvocationId(),
): LocalDatabaseRestoreTarget => {
  const kind = 'platform' as const
  return {
    check: 'platform-backup-restore',
    expectedMigrationCount: migrationCount(platformMigrationsFolder),
    invocationId,
    kind,
    runtimeProbe: {
      expectedRows: 1,
      readText: 'select id from public.municipalities limit 1',
      writeText: platformRuntimeRestoreWriteProbe,
    },
    scratchDatabase: localDatabaseRestoreScratchName(kind, invocationId),
    source: config.platform,
  }
}

export const assertLocalBackupRestoreTarget = (
  config: ReturnType<typeof loadLocalDatabaseConfig>,
  invocationId = createLocalDatabaseRestoreInvocationId(),
): void => {
  assertLocalDatabaseRestoreTarget(
    config,
    localMunicipalityRestoreTarget(config, invocationId),
  )
}

export const assertLocalPlatformBackupRestoreTarget = (
  config: ReturnType<typeof loadLocalDatabaseConfig>,
  invocationId = createLocalDatabaseRestoreInvocationId(),
): void => {
  assertLocalDatabaseRestoreTarget(config, platformTarget(config, invocationId))
}

export const verifyLocalTenantBackupRestore = async (): Promise<void> => {
  const config = loadLocalDatabaseConfig()
  const targets = [
    localMunicipalityRestoreTarget(config),
    platformTarget(config),
  ]
  for (const target of targets) {
    const evidence = await runLocalDatabaseBackupRestore(config, target)
    console.info(JSON.stringify(evidence))
  }
}

if (import.meta.main) await verifyLocalTenantBackupRestore()
