import type { Meter } from '@opentelemetry/api'
import { describe, expect, it } from 'vitest'

import { jobsFunctionIds } from './function-ids'
import { createJobsOperationalMetrics } from './operational-metrics'

type Measurement = {
  readonly name: string
  readonly value: number
  readonly attributes: Readonly<Record<string, string>>
}

const capturingMeter = () => {
  const gauges: Measurement[] = []
  const counters: Measurement[] = []
  const instrument = (target: Measurement[], name: string) => ({
    record: (value: number, attributes = {}) =>
      target.push({ name, value, attributes }),
    add: (value: number, attributes = {}) =>
      target.push({ name, value, attributes }),
  })
  const meter = {
    createGauge: (name: string) => instrument(gauges, name),
    createCounter: (name: string) => instrument(counters, name),
  } as unknown as Meter
  return { counters, gauges, meter }
}

describe('jobs operational metrics', () => {
  it('initializes only bounded upstream, search, and queue monitors', () => {
    const capture = capturingMeter()
    createJobsOperationalMetrics({
      meter: capture.meter,
      startedAt: new Date('2026-08-02T10:00:00.000Z'),
    })

    expect(
      capture.gauges.filter(
        ({ name }) => name === 'dosvit.jobs.upstream_sync.monitor_started',
      ),
    ).toHaveLength(3)
    expect(
      capture.gauges.filter(
        ({ name }) => name === 'dosvit.jobs.search_index.monitor_started',
      ),
    ).toHaveLength(13)
    expect(capture.gauges).toContainEqual({
      name: 'dosvit.notification.queue.monitor_started',
      value: new Date('2026-08-02T10:00:00.000Z').getTime() / 1_000,
      attributes: {},
    })
    expect(JSON.stringify(capture.gauges)).not.toContain('municipality')
  })

  it('records partial upstream failures without marking the fleet fresh', () => {
    const capture = capturingMeter()
    const metrics = createJobsOperationalMetrics({
      meter: capture.meter,
      startedAt: new Date('2026-08-02T10:00:00.000Z'),
    })

    metrics.recordFunctionSuccess(
      jobsFunctionIds.prozorroTendersPeriodicSynchronization,
      {
        targets: [
          { kind: 'synchronized' },
          { kind: 'synchronized' },
          { kind: 'synchronized' },
          { kind: 'failed' },
        ],
      },
      new Date('2026-08-02T10:15:00.000Z'),
    )

    expect(capture.counters.at(-1)).toEqual({
      name: 'dosvit.jobs.upstream_sync.executions',
      value: 1,
      attributes: {
        'operation.outcome': 'error',
        'sync.scope': 'fleet',
        'upstream.system': 'prozorro',
      },
    })
    expect(
      capture.gauges.some(
        ({ name }) => name === 'dosvit.jobs.upstream_sync.last_success',
      ),
    ).toBe(false)
  })

  it('advances fleet freshness only after a complete successful sync', () => {
    const capture = capturingMeter()
    const metrics = createJobsOperationalMetrics({
      meter: capture.meter,
      startedAt: new Date('2026-08-02T10:00:00.000Z'),
    })
    const completedAt = new Date('2026-08-02T10:15:00.000Z')

    metrics.recordFunctionSuccess(
      jobsFunctionIds.openBudgetPeriodicSynchronization,
      { targets: [{ kind: 'synchronized' }, { kind: 'synchronized' }] },
      completedAt,
    )

    expect(capture.gauges).toContainEqual({
      name: 'dosvit.jobs.upstream_sync.last_success',
      value: completedAt.getTime() / 1_000,
      attributes: { 'upstream.system': 'open-budget' },
    })
    expect(capture.counters.at(-1)?.attributes).toEqual({
      'operation.outcome': 'ok',
      'sync.scope': 'fleet',
      'upstream.system': 'open-budget',
    })
  })

  it('maps final function outcomes to provider failures and search freshness', () => {
    const capture = capturingMeter()
    const metrics = createJobsOperationalMetrics({
      meter: capture.meter,
      startedAt: new Date('2026-08-02T10:00:00.000Z'),
    })
    const completedAt = new Date('2026-08-02T11:00:00.000Z')

    metrics.recordFunctionFailure(
      jobsFunctionIds.eDataSpendingPeriodicSynchronization,
      completedAt,
    )
    metrics.recordFunctionSuccess(
      jobsFunctionIds.documentsPeriodicRebuild,
      {},
      completedAt,
    )
    metrics.recordFunctionSuccess(
      jobsFunctionIds.documentsRebuild,
      {},
      completedAt,
    )

    expect(capture.counters.at(-1)?.attributes).toEqual({
      'operation.outcome': 'error',
      'sync.scope': 'fleet',
      'upstream.system': 'e-data-spending',
    })
    expect(
      capture.gauges.filter(
        ({ name }) => name === 'dosvit.jobs.search_index.last_rebuild_success',
      ),
    ).toEqual([
      {
        name: 'dosvit.jobs.search_index.last_rebuild_success',
        value: completedAt.getTime() / 1_000,
        attributes: { 'dosvit.feature.key': 'documents' },
      },
    ])
  })

  it('records fleet queue depth and the oldest ready timestamp without labels', () => {
    const capture = capturingMeter()
    const metrics = createJobsOperationalMetrics({
      meter: capture.meter,
      startedAt: new Date('2026-08-02T10:00:00.000Z'),
    })

    metrics.recordFunctionSuccess(
      jobsFunctionIds.notificationQueueObservation,
      {
        municipalityCount: 3,
        readyCount: 12,
        oldestReadyAt: '2026-08-02T11:30:00.000Z',
        observedAt: '2026-08-02T12:00:00.000Z',
      },
      new Date('2026-08-02T12:00:00.000Z'),
    )

    expect(capture.gauges.slice(-3)).toEqual([
      {
        name: 'dosvit.notification.queue.ready_backlog',
        value: 12,
        attributes: {},
      },
      {
        name: 'dosvit.notification.queue.observed',
        value: new Date('2026-08-02T12:00:00.000Z').getTime() / 1_000,
        attributes: {},
      },
      {
        name: 'dosvit.notification.queue.oldest_ready',
        value: new Date('2026-08-02T11:30:00.000Z').getTime() / 1_000,
        attributes: {},
      },
    ])
  })

  it('ignores malformed function output at the telemetry boundary', () => {
    const capture = capturingMeter()
    const metrics = createJobsOperationalMetrics({
      meter: capture.meter,
      startedAt: new Date('2026-08-02T10:00:00.000Z'),
    })
    const before = capture.gauges.length

    expect(() =>
      metrics.recordFunctionSuccess(
        jobsFunctionIds.notificationQueueObservation,
        { recipientEmail: 'private@example.test', readyCount: -1 },
        new Date('2026-08-02T12:00:00.000Z'),
      ),
    ).not.toThrow()
    expect(capture.gauges).toHaveLength(before)
  })
})
