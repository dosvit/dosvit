import { expect, test } from '@playwright/test'

import {
  assertNoGlobalOverflow,
  authenticateBrowserPage,
  type BrowserAccess,
  installBrowserDiagnostics,
  openDosvitPage,
  prepareDeterministicPage,
  scanAccessibility,
} from '../browser-contract'
import { adminOrigin, type BrowserSurface, publicOrigin } from '../environment'

type HostRouteCase = {
  readonly access: BrowserAccess
  readonly expectedHeading?: string
  readonly expectedStatus?: number
  readonly mainSelector?: string
  readonly origin: string
  readonly path: string
  readonly shellSelector?: string
  readonly successSelector?: string
  readonly surface: BrowserSurface
}

const hostRoutes: readonly HostRouteCase[] = [
  {
    access: 'anonymous',
    surface: 'public',
    origin: publicOrigin,
    path: '/search',
  },
  {
    access: 'anonymous',
    surface: 'admin',
    origin: adminOrigin,
    path: '/auth/signed-out',
    expectedStatus: 200,
    shellSelector: '.signed-out',
    mainSelector: '.signed-out',
    expectedHeading: 'Ви вийшли з DOSVIT',
  },
  {
    access: 'admin',
    surface: 'admin',
    origin: adminOrigin,
    path: '/settings/features',
    expectedHeading: 'Модулі громади',
    successSelector: '.feature-catalog__list .feature-row',
  },
  {
    access: 'platform-operator',
    surface: 'admin',
    origin: adminOrigin,
    path: '/platform',
    expectedHeading: 'Реєстр громад',
    successSelector: '.registry-panel .registry-item',
  },
  {
    access: 'manager',
    surface: 'admin',
    origin: adminOrigin,
    path: '/staff-profile',
    expectedHeading: 'Мій профіль працівника',
    successSelector: '.staff-profile-card',
  },
  {
    access: 'manager',
    surface: 'admin',
    origin: adminOrigin,
    path: '/support',
    expectedHeading: 'Повідомити про проблему',
    successSelector: '.support-preview',
  },
  {
    access: 'manager',
    surface: 'admin',
    origin: adminOrigin,
    path: '/notifications',
    expectedHeading: 'Доставка повідомлень',
    successSelector:
      'section[aria-labelledby="delivery-history-title"] tbody tr',
  },
  {
    access: 'admin',
    surface: 'admin',
    origin: adminOrigin,
    path: '/team',
    expectedHeading: 'Команда громади',
    successSelector: '.member-list .member-row',
  },
]

for (const route of hostRoutes) {
  const snapshotName = route.path.slice(1).replaceAll('/', '-')

  test(`${route.surface} host route ${route.path} keeps its render contract`, async ({
    page,
  }) => {
    const diagnostics = installBrowserDiagnostics(page)
    try {
      await prepareDeterministicPage(page)
      await authenticateBrowserPage(page, route.access)
      await openDosvitPage(page, route)
      await page.waitForLoadState('networkidle')

      const heading = page.locator('h1').first()
      await expect(heading).toBeVisible()
      if (route.expectedHeading) {
        await expect(heading).toHaveText(route.expectedHeading)
      }
      if (route.successSelector) {
        await expect(page.locator(route.successSelector).first()).toBeVisible()
        await expect(page.locator('.admin-error')).toHaveCount(0)
      }
      await assertNoGlobalOverflow(page)
      expect(await scanAccessibility(page)).toMatchSnapshot(
        `${route.surface}-${snapshotName}-axe.json`,
      )
      await expect(page).toHaveScreenshot(
        `${route.surface}-${snapshotName}.png`,
      )
    } finally {
      diagnostics.assertClean({ soft: true })
    }
  })
}
