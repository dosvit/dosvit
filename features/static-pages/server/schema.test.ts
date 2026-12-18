import { getTableConfig } from 'drizzle-orm/pg-core'
import { describe, expect, it } from 'vitest'

import { staticPageSlugRedirects } from './schema'

describe('Static Pages Drizzle schema', () => {
  it('keeps historical slugs tenant-local and tied to a stable page', () => {
    const config = getTableConfig(staticPageSlugRedirects)

    expect(config.columns.map((column) => column.name)).toEqual([
      'oldSlug',
      'pageId',
      'createdAt',
    ])
    expect(config.columns.map((column) => column.name)).not.toContain(
      'municipalityId',
    )
    expect(config.foreignKeys).toHaveLength(1)
    expect(config.checks.map((value) => value.name)).toContain(
      'static_page_slug_redirects_nonblank_slug_check',
    )
    expect(config.indexes.map((value) => value.config.name)).toContain(
      'static_page_slug_redirects_page_index',
    )
  })
})
