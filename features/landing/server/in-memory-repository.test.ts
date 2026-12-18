import { describe, expect, it } from 'vitest'
import { createInMemoryLandingRepository } from './in-memory-repository'
import type { LandingMutation } from './repository'
import { createLandingTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const fixture = createLandingTestFixture(
  municipalityId,
  'Тестова громада',
  new Date('2026-01-01T08:00:00.000Z'),
)
const mutation: LandingMutation = {
  actor: {
    id: '00000000-0000-4000-8000-000000000003',
    municipalityId,
    subject: 'test-user',
    organizationId: 'org_test_hromada',
    displayName: 'Вигадана адміністраторка',
  },
  requestId: 'landing-repository-test',
  occurredAt: new Date('2026-02-01T12:00:00.000Z'),
}

describe('In-memory Landing repository', () => {
  it('publishes only enabled owners and active rows while retaining dormant data', async () => {
    const repository = createInMemoryLandingRepository(fixture)
    const page = await repository.getPage([
      'landing',
      'news',
      'documents',
      'links',
      'calendar',
    ])
    const editor = await repository.getEditor()

    expect(page.shortcuts).toHaveLength(4)
    expect(
      page.sections.map((section) => section.contributionKey),
    ).not.toContain('survey.latest-surveys')
    expect(page.partners.every((partner) => !('isActive' in partner))).toBe(
      true,
    )
    expect(page.partners).toHaveLength(5)
    expect(page.usefulLinks).toHaveLength(2)

    expect(
      editor.sections.some(
        (section) => section.contributionKey === 'survey.latest-surveys',
      ),
    ).toBe(true)
    expect(editor.partners.filter((partner) => !partner.isActive)).toHaveLength(
      1,
    )
    expect(editor.usefulLinks.filter((link) => !link.isActive)).toHaveLength(1)
  })

  it('hides the entire shortcut set when fewer than three owners are enabled', async () => {
    const repository = createInMemoryLandingRepository(fixture)
    const page = await repository.getPage(['landing', 'news', 'links'])

    expect(page.shortcuts).toEqual([])
    expect(page.sections.map((section) => section.contributionKey)).toEqual([
      'news.latest-news',
      'links.external-links',
    ])
  })

  it('preserves dormant placements through exact replacement operations', async () => {
    const ids = [
      '91000000-0000-4000-8000-000000000090',
      '91000000-0000-4000-8000-000000000091',
    ]
    const repository = createInMemoryLandingRepository(
      fixture,
      undefined,
      () => {
        const id = ids.shift()
        if (!id) {
          throw new Error('Test identifier sequence exhausted')
        }
        return id
      },
    )

    const shortcutResult = await repository.replaceShortcuts(
      ['news', 'survey', 'documents'],
      mutation,
    )
    expect(shortcutResult).toMatchObject({ kind: 'saved' })
    if (shortcutResult.kind !== 'saved') {
      throw new Error('Expected saved shortcut replacement')
    }
    expect(shortcutResult.value.map((item) => item.featureKey)).toEqual([
      'news',
      'survey',
      'documents',
    ])

    const sectionResult = await repository.replaceSections(
      ['survey.latest-surveys', 'links.external-links'],
      mutation,
    )
    expect(sectionResult).toMatchObject({ kind: 'saved' })
    const editor = await repository.getEditor()
    expect(editor.shortcuts.map((item) => item.featureKey)).toContain('survey')
    expect(editor.sections.map((item) => item.contributionKey)).toEqual([
      'survey.latest-surveys',
      'links.external-links',
    ])
  })

  it('rejects unavailable or cross-lifecycle objects before mutation', async () => {
    const repository = createInMemoryLandingRepository(fixture)
    const pendingObject = fixture.storedObjects.find(
      (object) => object.state === 'pending',
    )
    if (!pendingObject) {
      throw new Error('Landing fixture must include a pending object')
    }

    const result = await repository.updateAppearance(
      {
        ...fixture.appearance,
        coverObjectId: pendingObject.id,
      },
      mutation,
    )
    expect(result).toEqual({ kind: 'object-not-ready' })
    expect((await repository.getEditor()).appearance.cover?.id).toBe(
      fixture.appearance.coverObjectId,
    )
    expect(repository.listAuditEvents()).toEqual([])
  })

  it('requires an exact complete order and audits one semantic reorder', async () => {
    const repository = createInMemoryLandingRepository(fixture)
    const current = await repository.getEditor()
    const reversed = current.informers.map((item) => item.id).reverse()

    await expect(
      repository.reorderInformers(reversed.slice(1), mutation),
    ).resolves.toEqual({ kind: 'incomplete-order' })

    const result = await repository.reorderInformers(reversed, mutation)
    expect(result).toMatchObject({ kind: 'saved' })
    expect(
      (await repository.getEditor()).informers.map((item) => item.id),
    ).toEqual(reversed)
    expect(repository.listAuditEvents().map((event) => event.action)).toEqual([
      'landing.informers.reordered',
    ])
  })

  it('rolls back a proposed write when audit append fails', async () => {
    const repository = createInMemoryLandingRepository(fixture, async () => {
      throw new Error('audit unavailable')
    })
    const before = await repository.getEditor()

    await expect(
      repository.setUsefulLinkActive(
        before.usefulLinks[0]?.id ?? '',
        false,
        mutation,
      ),
    ).rejects.toThrow('audit unavailable')
    expect(await repository.getEditor()).toEqual(before)
  })
})
