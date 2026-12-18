import { expect, test } from '@playwright/test'

import {
  assertNoGlobalOverflow,
  installBrowserDiagnostics,
  openDosvitPage,
  prepareDeterministicPage,
  scanAccessibility,
} from '../browser-contract'
import {
  type BrowserSurface,
  type MunicipalityTheme,
  municipalityThemeOrigins,
} from '../environment'

const themes = Object.keys(
  municipalityThemeOrigins,
) as readonly MunicipalityTheme[]
const surfaces = [
  'public',
  'admin',
] as const satisfies readonly BrowserSurface[]

for (const surface of surfaces) {
  test.describe(`${surface} municipality themes`, () => {
    for (const theme of themes) {
      test(`${theme} keeps the shared shell contract`, async ({ page }) => {
        const diagnostics = installBrowserDiagnostics(page)
        const municipality = municipalityThemeOrigins[theme]
        await prepareDeterministicPage(page)
        await openDosvitPage(page, {
          origin: municipality[surface],
          path: '/',
          surface,
        })

        await expect(page.locator('html')).toHaveAttribute(
          'data-dosvit-theme',
          theme,
        )
        await assertNoGlobalOverflow(page)
        expect(await scanAccessibility(page)).toMatchSnapshot(
          `${surface}-${theme}-shell-axe.json`,
        )
        await expect(page).toHaveScreenshot(`${surface}-${theme}-shell.png`)
        diagnostics.assertClean()
      })
    }
  })
}
