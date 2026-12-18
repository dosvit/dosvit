import { expect, test } from '@playwright/test'

import {
  assertNoGlobalOverflow,
  installBrowserDiagnostics,
  openDosvitPage,
  prepareDeterministicPage,
} from '../browser-contract'
import { adminOrigin, publicOrigin } from '../environment'

const hasVisibleFocusTreatment = async (
  locator: import('@playwright/test').Locator,
): Promise<boolean> =>
  locator.evaluate((element) => {
    const style = getComputedStyle(element)
    const visibleOutline =
      style.outlineStyle !== 'none' && Number.parseFloat(style.outlineWidth) > 0
    return visibleOutline || style.boxShadow !== 'none'
  })

test('public legacy alias preserves query and fragment through redirect', async ({
  page,
}) => {
  const diagnostics = installBrowserDiagnostics(page)
  await prepareDeterministicPage(page)
  const response = await openDosvitPage(page, {
    origin: publicOrigin,
    path: '/old-news?from=legacy#main-content',
    surface: 'public',
  })

  await expect(page).toHaveURL(`${publicOrigin}/news?from=legacy#main-content`)
  const redirectedFrom = response?.request().redirectedFrom()
  if (redirectedFrom) {
    expect((await redirectedFrom.response())?.status()).toBe(301)
  }
  await expect(page.locator('h1').first()).toBeVisible()
  await assertNoGlobalOverflow(page)
  diagnostics.assertClean()
})

test('public mobile chrome preserves keyboard and accessibility behavior', async ({
  page,
}, testInfo) => {
  test.skip(!testInfo.project.name.startsWith('mobile'))
  const diagnostics = installBrowserDiagnostics(page)
  await prepareDeterministicPage(page)
  await openDosvitPage(page, {
    origin: publicOrigin,
    path: '/',
    surface: 'public',
  })

  const skipLink = page.getByRole('link', {
    name: 'Перейти до основного вмісту',
  })
  await skipLink.focus()
  await expect(skipLink).toBeFocused()
  expect(await hasVisibleFocusTreatment(skipLink)).toBe(true)
  await skipLink.press('Enter')
  await expect(page.locator('#main-content')).toBeFocused()

  const menuButton = page.getByRole('button', { name: /Розділи/u })
  await menuButton.click()
  await expect(menuButton).toHaveAttribute('aria-expanded', 'true')
  await menuButton.press('Escape')
  await expect(menuButton).toHaveAttribute('aria-expanded', 'false')
  await expect(menuButton).toBeFocused()

  await menuButton.click()
  await page
    .getByRole('button', {
      name: 'Увімкнути версію для людей із порушенням зору',
    })
    .click()
  await expect(page.locator('html')).toHaveAttribute(
    'data-dosvit-accessibility',
    'high-contrast',
  )
  const increaseText = page.getByRole('button', {
    name: 'Збільшити розмір тексту',
  })
  for (let step = 0; step < 4; step += 1) {
    await increaseText.click()
  }
  await expect(increaseText).toBeDisabled()
  await assertNoGlobalOverflow(page)

  await page.goto(`${publicOrigin}/documents`)
  await expect(page.locator('html')).toHaveAttribute(
    'data-dosvit-accessibility',
    'high-contrast',
  )
  await expect(page.locator('html')).toHaveAttribute(
    'data-dosvit-font-scale',
    '4',
  )
  diagnostics.assertClean()
})

test('admin mobile chrome closes its module disclosure with focus restored', async ({
  page,
}, testInfo) => {
  test.skip(!testInfo.project.name.startsWith('mobile'))
  const diagnostics = installBrowserDiagnostics(page)
  await prepareDeterministicPage(page)
  await openDosvitPage(page, {
    origin: adminOrigin,
    path: '/',
    surface: 'admin',
  })

  const skipLink = page.getByRole('link', {
    name: 'Перейти до основного вмісту',
  })
  await skipLink.focus()
  await expect(skipLink).toBeFocused()
  expect(await hasVisibleFocusTreatment(skipLink)).toBe(true)
  await skipLink.press('Enter')
  await expect(page.locator('#admin-main-content')).toBeFocused()

  const menuButton = page.getByRole('button', { name: /Модулі/u })
  await menuButton.click()
  await expect(menuButton).toHaveAttribute('aria-expanded', 'true')
  await menuButton.press('Escape')
  await expect(menuButton).toHaveAttribute('aria-expanded', 'false')
  await expect(menuButton).toBeFocused()
  await assertNoGlobalOverflow(page)
  diagnostics.assertClean()
})
