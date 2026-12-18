import { getTableConfig } from 'drizzle-orm/pg-core'
import { describe, expect, it } from 'vitest'

import {
  calendarEventAttachments,
  calendarEventGalleryItems,
  calendarEventInlineImages,
  calendarEventState,
  calendarEvents,
  calendarEventTagLinks,
} from './schema'

describe('Calendar Drizzle schema', () => {
  it('keeps lifecycle, interval, organizer, and rich-text invariants in PostgreSQL', () => {
    const checkNames = getTableConfig(calendarEvents).checks.map(
      (value) => value.name,
    )
    expect(checkNames).toEqual(
      expect.arrayContaining([
        'calendar_events_interval_check',
        'calendar_events_organizer_check',
        'calendar_events_archive_state_check',
        'calendar_events_body_check',
        'calendar_events_html_size_check',
      ]),
    )
    expect(calendarEventState.enumValues).toEqual([
      'draft',
      'published',
      'archived',
    ])
  })

  it('uses real same-database foreign keys and no municipality discriminator', () => {
    const config = getTableConfig(calendarEvents)
    expect(config.columns.map((column) => column.name)).not.toContain(
      'municipalityId',
    )
    expect(config.foreignKeys).toHaveLength(6)
    expect(config.indexes.map((value) => value.config.name)).toEqual(
      expect.arrayContaining([
        'calendar_events_slug_unique',
        'calendar_events_public_interval_index',
        'calendar_events_admin_index',
      ]),
    )
  })

  it('models Event tags and ordered object relations explicitly', () => {
    expect(getTableConfig(calendarEventTagLinks).primaryKeys).toHaveLength(1)
    expect(
      getTableConfig(calendarEventGalleryItems).indexes.map(
        (value) => value.config.name,
      ),
    ).toContain('calendar_event_gallery_order_unique')
    expect(
      getTableConfig(calendarEventAttachments).indexes.map(
        (value) => value.config.name,
      ),
    ).toContain('calendar_event_attachments_order_unique')
  })

  it('keeps inline-image identity as the minimal body-derived relation', () => {
    const config = getTableConfig(calendarEventInlineImages)
    expect(config.columns.map((column) => column.name)).toEqual([
      'eventId',
      'objectId',
    ])
    expect(config.primaryKeys).toHaveLength(1)
    expect(config.foreignKeys).toHaveLength(2)
    expect(config.indexes.map((value) => value.config.name)).toEqual([
      'calendar_event_inline_images_object_index',
    ])
  })
})
