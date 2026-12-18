import { calendarEventInlineImages } from '@dosvit/calendar/server/schema'
import { getTableConfig } from 'drizzle-orm/pg-core'
import { describe, expect, it } from 'vitest'

import { loadTenantMigrationPlan } from './tenant-migration-plan'

describe('Calendar inline-image tenant migration', () => {
  it('keeps the relation as the minimal event/object identity set', () => {
    const table = getTableConfig(calendarEventInlineImages)
    expect(table.columns.map(({ name }) => name)).toEqual([
      'eventId',
      'objectId',
    ])
    expect(table.foreignKeys).toHaveLength(2)
    expect(table.indexes.map(({ config }) => config.name)).toEqual([
      'calendar_event_inline_images_object_index',
    ])
  })

  it('adds only the body-derived event/object relation with restrictive media deletion', () => {
    const migration = loadTenantMigrationPlan().find(
      ({ id }) => id === '0036_silly_luke_cage',
    )
    expect(migration).toBeDefined()
    const sql = migration?.statements.join('\n') ?? ''

    expect(sql).toContain('CREATE TABLE "calendar_event_inline_images"')
    expect(sql).toContain(
      'CONSTRAINT "calendar_event_inline_images_primary" PRIMARY KEY("event_id","object_id")',
    )
    expect(sql).toContain('REFERENCES "public"."calendar_events"("id")')
    expect(sql).toContain('ON DELETE cascade ON UPDATE restrict')
    expect(sql).toContain('REFERENCES "public"."stored_objects"("id")')
    expect(sql).toContain('ON DELETE restrict ON UPDATE restrict')
    expect(sql).toContain('"object_id","event_id"')
    expect(sql.match(/CREATE TABLE/gu)).toHaveLength(1)
    expect(sql).not.toContain('municipality_id')
  })
})
