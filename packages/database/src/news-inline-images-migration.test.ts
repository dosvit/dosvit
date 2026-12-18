import { newsArticleInlineImages } from '@dosvit/news/server/schema'
import { getTableConfig } from 'drizzle-orm/pg-core'
import { describe, expect, it } from 'vitest'

import { loadTenantMigrationPlan } from './tenant-migration-plan'

describe('News inline-image tenant migration', () => {
  it('keeps the relation as the minimal article/object identity set', () => {
    const table = getTableConfig(newsArticleInlineImages)
    expect(table.columns.map(({ name }) => name)).toEqual([
      'articleId',
      'objectId',
    ])
    expect(table.foreignKeys).toHaveLength(2)
    expect(table.indexes.map(({ config }) => config.name)).toEqual([
      'news_article_inline_images_object_index',
    ])
  })

  it('adds only the body-derived article/object relation with restrictive media deletion', () => {
    const migration = loadTenantMigrationPlan().find(
      ({ id }) => id === '0035_married_warstar',
    )
    expect(migration).toBeDefined()
    const sql = migration?.statements.join('\n') ?? ''

    expect(sql).toContain('CREATE TABLE "news_article_inline_images"')
    expect(sql).toContain(
      'CONSTRAINT "news_article_inline_images_primary" PRIMARY KEY("article_id","object_id")',
    )
    expect(sql).toContain('REFERENCES "public"."news_articles"("id")')
    expect(sql).toContain('ON DELETE cascade ON UPDATE restrict')
    expect(sql).toContain('REFERENCES "public"."stored_objects"("id")')
    expect(sql).toContain('ON DELETE restrict ON UPDATE restrict')
    expect(sql).toContain('"object_id","article_id"')
    expect(sql.match(/CREATE TABLE/gu)).toHaveLength(1)
    expect(sql).not.toContain('municipality_id')
  })
})
