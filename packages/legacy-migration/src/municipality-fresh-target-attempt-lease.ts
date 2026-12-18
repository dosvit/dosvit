import {
  type MunicipalityFreshTargetAttemptLeaseInput,
  municipalityFreshTargetAttemptLeaseInputSchema,
  municipalityFreshTargetAttemptLeaseKey,
} from '@dosvit/contracts/municipality-fresh-target'
import type { ClientConfig } from 'pg'
import { Client } from 'pg'

export {
  type MunicipalityFreshTargetAttemptLeaseInput,
  municipalityFreshTargetAttemptLeaseInputSchema,
  municipalityFreshTargetAttemptLeaseKey,
} from '@dosvit/contracts/municipality-fresh-target'

export type MunicipalityFreshTargetAttemptLease = {
  /**
   * Owns the lease across the full operator flow and exposes the same locked
   * PostgreSQL session to the final route-switch transaction.
   */
  readonly withImportAttempt: <Result>(
    input: MunicipalityFreshTargetAttemptLeaseInput,
    run: (
      platformLeaseClient: Client,
      attemptSignal?: AbortSignal,
    ) => Promise<Result>,
  ) => Promise<Result>
  /** Holds one session-level lock from the first importer through reconcile. */
  readonly holdImportAttempt: (
    input: MunicipalityFreshTargetAttemptLeaseInput,
  ) => Promise<void>
  readonly assertImportAttemptHeld: (
    input: MunicipalityFreshTargetAttemptLeaseInput,
  ) => Promise<void>
  readonly releaseImportAttempt: (
    input: MunicipalityFreshTargetAttemptLeaseInput,
  ) => Promise<void>
  /** A reset uses the same lock key and refuses while an import is alive. */
  readonly withResetAttempt: <Result>(
    input: MunicipalityFreshTargetAttemptLeaseInput,
    reset: (attemptSignal?: AbortSignal) => Promise<Result>,
  ) => Promise<Result>
}

const sameAttempt = (
  left: MunicipalityFreshTargetAttemptLeaseInput,
  right: MunicipalityFreshTargetAttemptLeaseInput,
): boolean =>
  left.municipalityId === right.municipalityId &&
  left.bundleChecksum === right.bundleChecksum &&
  left.candidateDatabaseName === right.candidateDatabaseName

type HeldAttempt = {
  readonly input: MunicipalityFreshTargetAttemptLeaseInput
  readonly client: Client
  readonly controller: AbortController
  keepalive: ReturnType<typeof setInterval> | undefined
  probe: Promise<void> | undefined
  lost: Error | undefined
}

const lock = async (client: Client, key: string): Promise<boolean> =>
  (
    await client.query<{ readonly locked: boolean }>({
      text: 'select pg_try_advisory_lock(hashtextextended($1, 0)) as locked',
      values: [key],
    })
  ).rows[0]?.locked === true

const ownsLock = async (client: Client, key: string): Promise<boolean> =>
  (
    await client.query<{ readonly locked: boolean }>({
      text: `
        with advisory_key as (
          select hashtextextended($1, 0) as value
        )
        select exists (
          select 1 from pg_locks, advisory_key
          where locktype = 'advisory' and pid = pg_backend_pid() and granted
            and classid = ((value >> 32) & 4294967295)::oid
            and objid = (value & 4294967295)::oid and objsubid = 1
        ) as locked
      `,
      values: [key],
    })
  ).rows[0]?.locked === true

const unlock = async (client: Client, key: string): Promise<void> => {
  const result = await client.query<{ readonly unlocked: boolean }>({
    text: 'select pg_advisory_unlock(hashtextextended($1, 0)) as unlocked',
    values: [key],
  })
  if (result.rows[0]?.unlocked !== true) {
    throw new Error('Municipality migration attempt lease was not owned')
  }
}

/**
 * Uses a session advisory lock so a crashed importer automatically releases
 * its attempt. The same instance must be supplied to importer and reconciler;
 * reset processes may create another instance against the same platform DB.
 */
export const createPostgresMunicipalityFreshTargetAttemptLease = (
  platformConfig: ClientConfig,
  options: { readonly keepaliveIntervalMs?: number } = {},
): MunicipalityFreshTargetAttemptLease => {
  const keepaliveIntervalMs = options.keepaliveIntervalMs ?? 15_000
  if (
    !Number.isSafeInteger(keepaliveIntervalMs) ||
    keepaliveIntervalMs < 10 ||
    keepaliveIntervalMs > 60_000
  ) {
    throw new Error('Municipality attempt keepalive interval is invalid')
  }
  let held: HeldAttempt | undefined
  let managedImportAttempt = false

  const markLost = (current: HeldAttempt, error: unknown): void => {
    if (current.lost) return
    current.lost = new Error(
      'Municipality migration attempt lease ownership was lost',
      { cause: error },
    )
    current.controller.abort(current.lost)
  }

  const probeHeld = async (current: HeldAttempt): Promise<void> => {
    if (current.lost || held !== current) return
    try {
      if (
        !(await ownsLock(
          current.client,
          municipalityFreshTargetAttemptLeaseKey(current.input),
        ))
      ) {
        markLost(current, new Error('Advisory lock is no longer owned'))
      }
    } catch (error) {
      markLost(current, error)
    }
  }

  const scheduleProbe = (current: HeldAttempt): void => {
    if (current.probe || current.lost || held !== current) return
    current.probe = probeHeld(current).finally(() => {
      current.probe = undefined
    })
  }

  const releaseHeld = async (
    input: MunicipalityFreshTargetAttemptLeaseInput,
  ): Promise<void> => {
    if (!held || !sameAttempt(held.input, input)) {
      throw new Error('Cannot release an unowned municipality import attempt')
    }
    const current = held
    held = undefined
    if (current.keepalive) clearInterval(current.keepalive)
    if (current.probe) await current.probe
    try {
      if (!current.lost) {
        await unlock(
          current.client,
          municipalityFreshTargetAttemptLeaseKey(input),
        )
      }
    } finally {
      await current.client.end().catch(() => undefined)
    }
  }

  const lease: MunicipalityFreshTargetAttemptLease = {
    withImportAttempt: async (rawInput, run) => {
      const input =
        municipalityFreshTargetAttemptLeaseInputSchema.parse(rawInput)
      if (managedImportAttempt) {
        throw new Error('Municipality import attempt scope is already active')
      }
      await lease.holdImportAttempt(input)
      const client = held?.client
      if (!client || !held || !sameAttempt(held.input, input)) {
        throw new Error('Municipality import attempt lease was not retained')
      }
      managedImportAttempt = true
      const current = held
      try {
        const result = await run(client, current.controller.signal)
        if (current.lost) throw current.lost
        return result
      } finally {
        managedImportAttempt = false
        await releaseHeld(input)
      }
    },
    holdImportAttempt: async (rawInput) => {
      const input =
        municipalityFreshTargetAttemptLeaseInputSchema.parse(rawInput)
      if (held) {
        if (sameAttempt(held.input, input)) {
          const current = held
          await probeHeld(current)
          if (current.lost) throw current.lost
          return
        }
        throw new Error(
          'Attempt lease already holds another municipality bundle',
        )
      }
      const client = new Client({
        ...platformConfig,
        application_name: 'dosvit-municipality-import-attempt-lease',
        connectionTimeoutMillis:
          platformConfig.connectionTimeoutMillis ?? 5_000,
      })
      await client.connect()
      if (
        !(await lock(client, municipalityFreshTargetAttemptLeaseKey(input)))
      ) {
        await client.end()
        throw new Error('Municipality migration attempt is already active')
      }
      const current: HeldAttempt = {
        input,
        client,
        controller: new AbortController(),
        keepalive: undefined,
        probe: undefined,
        lost: undefined,
      }
      held = current
      client.on('error', (error) => markLost(current, error))
      current.keepalive = setInterval(
        () => scheduleProbe(current),
        keepaliveIntervalMs,
      )
      current.keepalive.unref()
    },
    assertImportAttemptHeld: async (rawInput) => {
      const input =
        municipalityFreshTargetAttemptLeaseInputSchema.parse(rawInput)
      if (!held || !sameAttempt(held.input, input)) {
        throw new Error(
          'Municipality reconciler does not own the import attempt',
        )
      }
      const current = held
      await probeHeld(current)
      if (current.lost) throw current.lost
    },
    releaseImportAttempt: async (rawInput) => {
      const input =
        municipalityFreshTargetAttemptLeaseInputSchema.parse(rawInput)
      // Nested adapters may clean up standalone runs, but cannot release the
      // operator-owned lease before fresh revalidation and activation.
      if (managedImportAttempt) return
      await releaseHeld(input)
    },
    withResetAttempt: async (rawInput, reset) => {
      const input =
        municipalityFreshTargetAttemptLeaseInputSchema.parse(rawInput)
      const client = new Client({
        ...platformConfig,
        application_name: 'dosvit-municipality-reset-attempt-lease',
        connectionTimeoutMillis:
          platformConfig.connectionTimeoutMillis ?? 5_000,
      })
      await client.connect()
      if (
        !(await lock(client, municipalityFreshTargetAttemptLeaseKey(input)))
      ) {
        await client.end()
        throw new Error('Candidate reset refused while an importer is active')
      }
      const controller = new AbortController()
      let lost: Error | undefined
      let probe: Promise<void> | undefined
      const markResetLost = (error: unknown): void => {
        if (lost) return
        lost = new Error(
          'Municipality candidate reset lease ownership was lost',
          { cause: error },
        )
        controller.abort(lost)
      }
      client.on('error', markResetLost)
      const probeReset = async (): Promise<void> => {
        if (lost) return
        try {
          if (
            !(await ownsLock(
              client,
              municipalityFreshTargetAttemptLeaseKey(input),
            ))
          ) {
            markResetLost(new Error('Advisory lock is no longer owned'))
          }
        } catch (error) {
          markResetLost(error)
        }
      }
      const keepalive = setInterval(() => {
        if (probe || lost) return
        probe = probeReset().finally(() => {
          probe = undefined
        })
      }, keepaliveIntervalMs)
      keepalive.unref()
      try {
        const result = await reset(controller.signal)
        if (lost) throw lost
        return result
      } finally {
        clearInterval(keepalive)
        if (probe) await probe
        try {
          if (!lost) {
            await unlock(client, municipalityFreshTargetAttemptLeaseKey(input))
          }
        } finally {
          await client.end().catch(() => undefined)
        }
      }
    },
  }
  return lease
}
