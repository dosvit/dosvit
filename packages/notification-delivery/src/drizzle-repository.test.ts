import { describe, expect, it, vi } from 'vitest'

import { inspectDrizzleNotificationQueue } from './drizzle-repository'

describe('notification queue repository observation', () => {
  it('returns the database aggregate without exposing request rows', async () => {
    const oldestReadyAt = new Date('2026-08-02T11:45:00.000Z')
    const where = vi.fn(async () => [{ readyCount: 4, oldestReadyAt }])
    const database = {
      select: vi.fn(() => ({
        from: vi.fn(() => ({ where })),
      })),
    }

    await expect(
      inspectDrizzleNotificationQueue(
        database as never,
        new Date('2026-08-02T12:00:00.000Z'),
      ),
    ).resolves.toEqual({ readyCount: 4, oldestReadyAt })
    expect(where).toHaveBeenCalledOnce()
  })

  it('rejects an invalid observation time before issuing a query', async () => {
    const database = { select: vi.fn() }

    await expect(
      inspectDrizzleNotificationQueue(database as never, new Date('invalid')),
    ).rejects.toThrow('observation time is invalid')
    expect(database.select).not.toHaveBeenCalled()
  })
})
