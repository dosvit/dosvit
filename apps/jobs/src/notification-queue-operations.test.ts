import { describe, expect, it, vi } from 'vitest'

import {
  createNotificationQueueOperations,
  type NotificationQueueDataSource,
} from './notification-queue-operations'

describe('notification queue observations', () => {
  it('aggregates ready work without exposing municipality dimensions', async () => {
    const now = new Date('2026-08-02T12:00:00.000Z')
    const dataSource = {
      listMunicipalityIds: vi.fn(async () => [
        'municipality-b',
        'municipality-a',
      ]),
      inspectMunicipality: vi.fn(async (municipalityId: string) =>
        municipalityId === 'municipality-a'
          ? {
              readyCount: 3,
              oldestReadyAt: new Date('2026-08-02T11:40:00.000Z'),
            }
          : {
              readyCount: 2,
              oldestReadyAt: new Date('2026-08-02T11:50:00.000Z'),
            },
      ),
    } satisfies NotificationQueueDataSource

    await expect(
      createNotificationQueueOperations(dataSource).inspectFleet({ now }),
    ).resolves.toEqual({
      municipalityCount: 2,
      readyCount: 5,
      oldestReadyAt: '2026-08-02T11:40:00.000Z',
      observedAt: '2026-08-02T12:00:00.000Z',
    })
    expect(dataSource.inspectMunicipality).toHaveBeenNthCalledWith(
      1,
      'municipality-b',
      now,
    )
    expect(dataSource.inspectMunicipality).toHaveBeenNthCalledWith(
      2,
      'municipality-a',
      now,
    )
  })

  it('ignores a municipality that stopped being ready during the scan', async () => {
    const dataSource = {
      listMunicipalityIds: vi.fn(async () => ['removed']),
      inspectMunicipality: vi.fn(async () => null),
    } satisfies NotificationQueueDataSource

    await expect(
      createNotificationQueueOperations(dataSource).inspectFleet({
        now: new Date('2026-08-02T12:00:00.000Z'),
      }),
    ).resolves.toEqual({
      municipalityCount: 0,
      readyCount: 0,
      oldestReadyAt: null,
      observedAt: '2026-08-02T12:00:00.000Z',
    })
  })
})
