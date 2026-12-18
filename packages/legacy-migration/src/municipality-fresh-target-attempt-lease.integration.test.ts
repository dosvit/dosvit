import { createHash, randomUUID } from 'node:crypto'

import {
  buildDatabaseUrl,
  loadLocalDatabaseConfig,
} from '@dosvit/database/local-config'
import { Client } from 'pg'
import { describe, expect, it } from 'vitest'

import { createPostgresMunicipalityFreshTargetAttemptLease } from './municipality-fresh-target-attempt-lease'

const checksum = (value: string): string =>
  createHash('sha256').update(value).digest('hex')

describe('PostgreSQL municipality fresh-target attempt lease', () => {
  it('holds one session through nested adapters and excludes reset', async () => {
    const config = loadLocalDatabaseConfig()
    const platform = {
      connectionString: buildDatabaseUrl(config, config.admin),
      connectionTimeoutMillis: 5_000,
    }
    const owner = createPostgresMunicipalityFreshTargetAttemptLease(platform)
    const reset = createPostgresMunicipalityFreshTargetAttemptLease(platform)
    const input = {
      municipalityId: randomUUID(),
      bundleChecksum: checksum(randomUUID()),
      candidateDatabaseName: `candidate_${randomUUID().replaceAll('-', '').slice(0, 12)}`,
    }

    await owner.withImportAttempt(input, async (client) => {
      const pid = await client.query<{ readonly pid: number }>(
        'select pg_backend_pid() as pid',
      )
      expect(pid.rows[0]?.pid).toBeTypeOf('number')
      await owner.holdImportAttempt(input)
      await owner.releaseImportAttempt(input)
      await owner.assertImportAttemptHeld(input)
      const competingAttempt = {
        ...input,
        bundleChecksum: checksum('reviewed-bundle-replacement'),
        candidateDatabaseName: `${input.candidateDatabaseName}_next`,
      }
      await expect(
        owner.assertImportAttemptHeld(competingAttempt),
      ).rejects.toThrow('does not own')
      await expect(
        reset.withResetAttempt(competingAttempt, async () => 'unsafe'),
      ).rejects.toThrow('reset refused while an importer is active')
    })

    await expect(
      reset.withResetAttempt(input, async () => 'reset-safe'),
    ).resolves.toBe('reset-safe')
  })

  it('aborts the managed attempt when its lease session is lost', async () => {
    const config = loadLocalDatabaseConfig()
    const platform = {
      connectionString: buildDatabaseUrl(config, config.admin),
      connectionTimeoutMillis: 5_000,
    }
    const owner = createPostgresMunicipalityFreshTargetAttemptLease(platform, {
      keepaliveIntervalMs: 25,
    })
    const killer = new Client(platform)
    await killer.connect()
    const input = {
      municipalityId: randomUUID(),
      bundleChecksum: checksum(randomUUID()),
      candidateDatabaseName: `candidate_${randomUUID().replaceAll('-', '').slice(0, 12)}`,
    }

    try {
      await expect(
        owner.withImportAttempt(input, async (client, signal) => {
          const pid = (
            await client.query<{ readonly pid: number }>(
              'select pg_backend_pid() as pid',
            )
          ).rows[0]?.pid
          expect(pid).toBeTypeOf('number')
          await killer.query('select pg_terminate_backend($1)', [pid])
          await new Promise<void>((resolve, reject) => {
            if (!signal) {
              reject(new Error('attempt signal is absent'))
              return
            }
            if (signal.aborted) {
              resolve()
              return
            }
            const timeout = setTimeout(
              () => reject(new Error('attempt signal was not aborted')),
              2_000,
            )
            signal.addEventListener(
              'abort',
              () => {
                clearTimeout(timeout)
                resolve()
              },
              { once: true },
            )
          })
          return 'unsafe-completion'
        }),
      ).rejects.toThrow('ownership was lost')
    } finally {
      await killer.end()
    }
  })

  it('aborts a reset when its lease session is lost', async () => {
    const config = loadLocalDatabaseConfig()
    const platform = {
      connectionString: buildDatabaseUrl(config, config.admin),
      connectionTimeoutMillis: 5_000,
    }
    const reset = createPostgresMunicipalityFreshTargetAttemptLease(platform, {
      keepaliveIntervalMs: 25,
    })
    const killer = new Client(platform)
    await killer.connect()
    const input = {
      municipalityId: randomUUID(),
      bundleChecksum: checksum(randomUUID()),
      candidateDatabaseName: `candidate_${randomUUID().replaceAll('-', '').slice(0, 12)}`,
    }

    try {
      await expect(
        reset.withResetAttempt(input, async (signal) => {
          const pid = (
            await killer.query<{ readonly pid: number }>({
              text: `
                select pid from pg_stat_activity
                where application_name = 'dosvit-municipality-reset-attempt-lease'
                  and pid <> pg_backend_pid()
                order by backend_start desc limit 1
              `,
            })
          ).rows[0]?.pid
          expect(pid).toBeTypeOf('number')
          await killer.query('select pg_terminate_backend($1)', [pid])
          await new Promise<void>((resolve, reject) => {
            if (!signal) {
              reject(new Error('reset signal is absent'))
              return
            }
            if (signal.aborted) {
              resolve()
              return
            }
            const timeout = setTimeout(
              () => reject(new Error('reset signal was not aborted')),
              2_000,
            )
            signal.addEventListener(
              'abort',
              () => {
                clearTimeout(timeout)
                resolve()
              },
              { once: true },
            )
          })
          return 'unsafe-reset-completion'
        }),
      ).rejects.toThrow('reset lease ownership was lost')
    } finally {
      await killer.end()
    }
  })
})
