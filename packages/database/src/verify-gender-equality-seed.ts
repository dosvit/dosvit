import type { GenderEqualityTestFixture } from '@dosvit/gender-equality/server/test-fixture'

import { assertCanonicalRows } from './seed-verification'
import type {
  genderEqualitySections,
  genderEqualitySettings,
} from './tenant/schema'

type SelectRow<Table extends { readonly $inferSelect: unknown }> =
  Table['$inferSelect']

export type GenderEqualitySeedRows = {
  readonly sections: readonly SelectRow<typeof genderEqualitySections>[]
  readonly settings: readonly SelectRow<typeof genderEqualitySettings>[]
}

export const assertGenderEqualitySeed = (input: {
  readonly fixture: GenderEqualityTestFixture
  readonly rows: GenderEqualitySeedRows
  readonly seededAt: Date
}): void => {
  const { fixture, rows, seededAt } = input
  const timestamp = seededAt.toISOString()
  assertCanonicalRows(
    'Gender Equality',
    'sections',
    rows.sections,
    fixture.sections.map((section) => ({
      key: section.key,
      body: section.body,
      bodyHtml: section.bodyHtml,
      isPublished: section.isPublished,
      revision: section.revision,
      createdAt: timestamp,
      updatedAt: section.updatedAt,
    })),
  )
  assertCanonicalRows('Gender Equality', 'settings', rows.settings, [
    {
      key: 'default',
      newsTagId: fixture.settings.newsTagId,
      documentsTagId: fixture.settings.documentsTagId,
      revision: fixture.settings.revision,
      createdAt: timestamp,
      updatedAt: fixture.settings.updatedAt,
    },
  ])
}
