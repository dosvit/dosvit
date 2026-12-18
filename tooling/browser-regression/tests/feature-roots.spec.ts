import { expect, test } from '@playwright/test'

import {
  assertNoGlobalOverflow,
  authenticateBrowserPage,
  installBrowserDiagnostics,
  openDosvitPage,
  prepareDeterministicPage,
  scanAccessibility,
} from '../browser-contract'
import { adminOrigin, type BrowserSurface, publicOrigin } from '../environment'
import { retainedFeatureRootBaselineCases } from '../feature-root-manifest'

const featureRoots = retainedFeatureRootBaselineCases.filter(
  (feature) => feature.snapshotSuite === 'feature-roots',
)

const surfaces = [
  { name: 'public', origin: publicOrigin },
  { name: 'admin', origin: adminOrigin },
] as const satisfies readonly {
  readonly name: BrowserSurface
  readonly origin: string
}[]

for (const surface of surfaces) {
  test.describe(`${surface.name} retained feature roots`, () => {
    for (const feature of featureRoots.filter(
      (feature) => feature.surface === surface.name,
    )) {
      test(`${feature.featureKey} stays responsive and accessible`, async ({
        page,
      }) => {
        const diagnostics = installBrowserDiagnostics(page)
        try {
          await prepareDeterministicPage(page)
          await authenticateBrowserPage(page, feature.access)
          await openDosvitPage(page, {
            origin: surface.origin,
            path: feature.path,
            surface: surface.name,
          })
          await page.waitForLoadState('networkidle')

          if (feature.successExpectation) {
            await expect(
              page.getByRole('heading', {
                exact: true,
                level: 1,
                name: feature.successExpectation.heading,
              }),
            ).toBeVisible()
            await expect(
              page.locator(feature.successExpectation.selector).first(),
            ).toBeVisible()
            await expect(page.locator('.admin-error')).toHaveCount(0)
          } else {
            await expect(page.locator('h1').first()).toBeVisible()
          }
          await assertNoGlobalOverflow(page)
          expect(await scanAccessibility(page)).toMatchSnapshot(
            `${surface.name}-${feature.featureKey}-axe.json`,
          )
          await expect(page).toHaveScreenshot(
            `${surface.name}-${feature.featureKey}.png`,
          )
        } finally {
          diagnostics.assertClean({ soft: true })
        }
      })
    }
  })
}
