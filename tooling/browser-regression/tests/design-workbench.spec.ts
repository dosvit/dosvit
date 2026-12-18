import { AxeBuilder } from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

import { publicOrigin } from '../environment'

/*
 * The component workbench renders every shared control in every state on one
 * page, which makes it the cheapest place to assert the properties that broke
 * repeatedly during the design reconciliation and that a per-route sweep
 * cannot see: controls of different heights in one row, a popup wider than
 * the viewport, tags spilling out of their trigger.
 *
 * The page is development-only, and the browser regression harness runs the
 * hosts with `nuxt dev`, so it is reachable here and absent from production.
 */
const workbenchUrl = `${publicOrigin}/workbench`

const setControl = async (
  page: import('@playwright/test').Page,
  label: string,
  value: string,
): Promise<void> => {
  await page
    .locator('.wb-control', { hasText: label })
    .locator('select')
    .selectOption(value)
}

/*
 * The workbench is the heaviest route in the product — every shared control in
 * every state on one page — and each test here loads it from scratch and waits
 * for the network to settle. With four workers on a `nuxt dev` server the
 * default 30s budget is not enough for the first navigations.
 */
test.describe.configure({ timeout: 90_000 })

test.describe('component workbench', () => {
  test('renders every story without console errors or overflow', async ({
    page,
  }) => {
    const consoleProblems: string[] = []
    page.on('console', (message) => {
      const text = message.text()
      if (message.type() === 'error' || text.includes('[Vue warn]')) {
        consoleProblems.push(text)
      }
    })
    page.on('pageerror', (error) => consoleProblems.push(String(error)))

    await page.goto(workbenchUrl, { waitUntil: 'networkidle' })

    await expect(page.locator('.wb-story')).not.toHaveCount(0)
    expect(consoleProblems).toEqual([])
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      ),
    ).toBeLessThanOrEqual(1)
  })

  test('keeps one control height across the filter bar', async ({ page }) => {
    await page.goto(workbenchUrl, { waitUntil: 'networkidle' })
    await page.locator('#filter-bar').scrollIntoViewIfNeeded()

    const heights = await page
      .locator(
        '#filter-bar .dv-input, #filter-bar [data-slot="select-trigger"], #filter-bar .facet-select__trigger, #filter-bar .date-range__trigger, #filter-bar .number-range, #filter-bar .dv-btn',
      )
      .evaluateAll((elements) =>
        elements.map((element) =>
          Math.round(element.getBoundingClientRect().height),
        ),
      )

    expect(heights.length).toBeGreaterThan(5)
    expect(new Set(heights)).toEqual(new Set([heights[0]]))
  })

  test('keeps every open overlay inside the viewport', async ({ page }) => {
    await page.goto(workbenchUrl, { waitUntil: 'networkidle' })

    const triggers = page.locator('#select [data-slot="select-trigger"]')
    const count = await triggers.count()
    expect(count).toBeGreaterThan(0)

    for (let index = 0; index < count; index += 1) {
      const trigger = triggers.nth(index)
      if (await trigger.isDisabled()) {
        continue
      }
      await trigger.scrollIntoViewIfNeeded()
      await trigger.click()

      const content = page.locator('[data-slot="select-content"]')
      await expect(content).toBeVisible()
      const box = await content.boundingBox()
      const viewport = page.viewportSize()
      expect(box, `select ${index} has no box`).not.toBeNull()
      expect(viewport).not.toBeNull()
      if (box && viewport) {
        expect(box.x, `select ${index} overflows left`).toBeGreaterThanOrEqual(
          -1,
        )
        expect(
          box.x + box.width,
          `select ${index} overflows right`,
        ).toBeLessThanOrEqual(viewport.width + 1)
      }

      await page.keyboard.press('Escape')
      await expect(content).toBeHidden()
    }
  })

  test('keeps the facet trigger from spilling its tags', async ({ page }) => {
    await page.goto(workbenchUrl, { waitUntil: 'networkidle' })

    const spills = await page
      .locator('#facet-tag-select .facet-select__trigger')
      .evaluateAll((triggers) =>
        triggers.flatMap((trigger) => {
          const bounds = trigger.getBoundingClientRect()
          return [...trigger.querySelectorAll('*')]
            .map((child) => child.getBoundingClientRect())
            .filter(
              (child) =>
                child.width > 0 &&
                (child.right > bounds.right + 1 ||
                  child.left < bounds.left - 1 ||
                  child.bottom > bounds.bottom + 1 ||
                  child.top < bounds.top - 1),
            ).length
        }),
      )

    expect(spills).toEqual(spills.map(() => 0))
  })

  /*
   * The dark palette is held to the same thresholds as the light one. It is
   * asserted here rather than only in the token test because the tokens are
   * `light-dark()` pairs whose branch is chosen by the browser.
   */
  test.describe('per colour scheme', () => {
    for (const scheme of ['light', 'dark'] as const) {
      test(`has no accessibility violations in ${scheme}`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme })
        await page.goto(workbenchUrl, { waitUntil: 'networkidle' })

        const results = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze()

        expect(
          results.violations.map(
            (violation) => `${violation.id}: ${violation.help}`,
          ),
        ).toEqual([])
      })
    }
  })

  /*
   * Surface crossed with colour scheme, not either alone.
   *
   * The two axes interact: an inverse band is a dark panel in the light
   * scheme and a light panel in the dark one, so ink chosen to be readable on
   * the first is unreadable on the second. Testing the surfaces only in the
   * default scheme missed exactly that — the link-variant button sat at
   * 2.42:1 on a dark-scheme inverse band with every test green.
   */
  test.describe('per surface', () => {
    for (const scheme of ['light', 'dark'] as const) {
      for (const surface of ['', 'is-sunken', 'is-inverse'] as const) {
        test(`has no accessibility violations on ${surface || 'canvas'} in ${scheme}`, async ({
          page,
        }) => {
          await page.emulateMedia({ colorScheme: scheme })
          await page.goto(workbenchUrl, { waitUntil: 'networkidle' })
          await setControl(page, 'Поверхня', surface)

          const results = await new AxeBuilder({ page })
            .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
            .analyze()

          expect(
            results.violations.map(
              (violation) => `${violation.id}: ${violation.help}`,
            ),
          ).toEqual([])
        })
      }
    }
  })
})

/*
 * Alignment is a property of a row, not of a component, so it is asserted on
 * the pages themselves rather than only on the workbench: every control in a
 * visual row shares a centre line. Cells are grouped by vertical overlap, not
 * by top edge — grouping by top edge is what let a bottom-aligned action cell
 * hide from an earlier version of this check.
 */
const alignmentSpread = async (
  page: import('@playwright/test').Page,
): Promise<readonly string[]> =>
  page.evaluate(() => {
    const CONTROL =
      'input, textarea, button, [data-slot="select-trigger"], .facet-select, .date-range__trigger, .number-range, .dv-input, .dv-btn'
    const problems: string[] = []

    for (const container of document.querySelectorAll<HTMLElement>(
      '.dv-filter-bar',
    )) {
      const cells = [...container.children].filter((child) => {
        const box = child.getBoundingClientRect()
        return box.width > 0 && box.height > 0
      })
      const bands: Element[][] = []
      for (const cell of [...cells].sort(
        (a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top,
      )) {
        const box = cell.getBoundingClientRect()
        const band = bands.at(-1)
        const first = band?.at(0)?.getBoundingClientRect()
        const overlap = first
          ? Math.min(first.bottom, box.bottom) - Math.max(first.top, box.top)
          : 0
        if (band && overlap > Math.min(first?.height ?? 0, box.height) / 2) {
          band.push(cell)
        } else {
          bands.push([cell])
        }
      }

      for (const [index, band] of bands.entries()) {
        const centres = band.flatMap((cell) => {
          const control = cell.matches(CONTROL)
            ? cell
            : cell.querySelector(CONTROL)
          if (!control) {
            return []
          }
          const box = control.getBoundingClientRect()
          return [box.top + box.height / 2]
        })
        if (centres.length < 2) {
          continue
        }
        const spread = Math.round(Math.max(...centres) - Math.min(...centres))
        if (spread > 2) {
          problems.push(`row ${index + 1}: ${spread}px`)
        }
      }
    }
    return problems
  })

test.describe('filter bar alignment', () => {
  const routes = [
    '/workbench',
    '/appeals/list',
    '/broadcasts',
    '/calendar',
    '/documents',
    '/e-data-spending',
    '/e-data-spending/documents',
    '/enterprises-registry',
    '/invest-projects',
    '/jobs',
    '/news',
    '/petitions/list',
    '/prozorro-tenders',
    '/public-discussions/acts',
    '/survey/all',
  ] as const

  for (const route of routes) {
    test(`keeps every control on one centre line on ${route}`, async ({
      page,
    }) => {
      await page.goto(`${publicOrigin}${route}`, { waitUntil: 'networkidle' })
      expect(await alignmentSpread(page)).toEqual([])
    })
  }
})

/*
 * A trailing icon must never sit on a line of its own. It happened on fourteen
 * routes at once because Nuxt Icon renders an inline SVG as a block box, which
 * no amount of per-page styling would have caught.
 */
const orphanedIcons = async (
  page: import('@playwright/test').Page,
): Promise<readonly string[]> =>
  page.evaluate(() => {
    const lastTextRect = (element: Element): DOMRect | null => {
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
      let last: Text | null = null
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if ((node.textContent ?? '').trim()) {
          last = node as Text
        }
      }
      if (!last) {
        return null
      }
      const range = document.createRange()
      range.selectNodeContents(last)
      return [...range.getClientRects()].at(-1) ?? null
    }

    return [...document.querySelectorAll('a, button')].flatMap((control) => {
      const icon = control.lastElementChild
      if (!icon || icon.tagName.toLowerCase() !== 'svg') {
        return []
      }
      const text = lastTextRect(control)
      const box = icon.getBoundingClientRect()
      if (!text || text.width === 0 || box.width === 0) {
        return []
      }
      return box.top >= text.bottom - 2
        ? [(control.textContent ?? '').trim().slice(0, 40)]
        : []
    })
  })

test.describe('trailing icons', () => {
  const routes = [
    '/appeals',
    '/broadcasts',
    '/enterprises-registry',
    '/participation-budget',
    '/petitions',
    '/petitions/rules',
    '/public-discussions',
    '/survey',
    '/survey/about',
  ] as const

  for (const route of routes) {
    test(`keeps every trailing icon beside its label on ${route}`, async ({
      page,
    }) => {
      await page.goto(`${publicOrigin}${route}`, { waitUntil: 'networkidle' })
      expect(await orphanedIcons(page)).toEqual([])
    })
  }
})
