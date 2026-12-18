import { expect, type Page, test } from '@playwright/test'

import {
  assertNoGlobalOverflow,
  installBrowserDiagnostics,
  openDosvitPage,
  prepareDeterministicPage,
  scanAccessibility,
} from '../browser-contract'
import { adminOrigin, publicOrigin } from '../environment'
import {
  type BrowserRouteAccess,
  collectSeededBrowserRouteCases,
} from '../seeded-route-cases'

const origins = {
  admin: adminOrigin,
  public: publicOrigin,
} as const

const browserToken = (access: Exclude<BrowserRouteAccess, 'anonymous'>) => {
  const name =
    access === 'manager'
      ? 'DOSVIT_BROWSER_REGRESSION_MANAGER_TOKEN'
      : 'DOSVIT_BROWSER_REGRESSION_MEMBER_TOKEN'
  const token = process.env[name]
  if (!token) {
    throw new Error(`${name} was not supplied by the Playwright config.`)
  }
  return token
}

const authenticate = async (
  page: Page,
  access: BrowserRouteAccess,
): Promise<void> => {
  if (access === 'anonymous') {
    return
  }
  await page.setExtraHTTPHeaders({
    authorization: `Bearer ${browserToken(access)}`,
  })
}

test.describe('all retained feature routes', () => {
  test.setTimeout(60_000)

  for (const route of collectSeededBrowserRouteCases()) {
    test(`${route.surface} ${route.path} renders its seeded contract`, async ({
      page,
    }) => {
      const diagnostics = installBrowserDiagnostics(page)
      await prepareDeterministicPage(page)
      await authenticate(page, route.access)

      const response = await openDosvitPage(page, {
        origin: origins[route.surface],
        path: route.concretePath,
        surface: route.surface,
        expectedStatus:
          route.expectation.kind === 'render'
            ? route.expectation.status
            : route.expectation.targetStatus,
      })
      await page.waitForLoadState('networkidle')

      if (route.expectation.kind === 'redirect') {
        await expect(page).toHaveURL(
          new URL(
            route.expectation.targetPath,
            origins[route.surface],
          ).toString(),
        )
        const sourceRequest = response?.request().redirectedFrom()
        expect(
          sourceRequest,
          'Expected an HTTP redirect source request.',
        ).not.toBeNull()
        expect((await sourceRequest?.response())?.status()).toBe(
          route.expectation.redirectStatus,
        )
      }

      await expect(page.locator('h1').first()).toBeVisible()
      await expect(page.locator('nuxt-error-overlay')).toHaveCount(0)
      await assertNoGlobalOverflow(page)
      await scanAccessibility(page)
      diagnostics.assertClean()
    })
  }
})
