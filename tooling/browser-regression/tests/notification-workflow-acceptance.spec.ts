import { expect, test } from '@playwright/test'

import {
  assertNoGlobalOverflow,
  installBrowserDiagnostics,
  openDosvitPage,
  prepareDeterministicPage,
  scanAccessibility,
} from '../browser-contract'
import { adminOrigin } from '../environment'

const managerToken = (): string => {
  const tokenName = 'DOSVIT_BROWSER_REGRESSION_MANAGER_TOKEN'
  const token = process.env[tokenName]
  if (!token) {
    throw new Error(
      'DOSVIT_BROWSER_REGRESSION_MANAGER_TOKEN was not supplied by the Playwright config.',
    )
  }
  return token
}

test('manager operates the shared notification queue and suppression history', async ({
  page,
}) => {
  const diagnostics = installBrowserDiagnostics(page)
  await prepareDeterministicPage(page)
  await page.setExtraHTTPHeaders({
    authorization: `Bearer ${managerToken()}`,
  })
  await openDosvitPage(page, {
    origin: adminOrigin,
    path: '/notifications',
    surface: 'admin',
  })
  await page.waitForLoadState('networkidle')

  await expect(
    page.getByRole('heading', { name: 'Доставка повідомлень' }),
  ).toBeVisible()
  await expect(page.getByText('Очікують').first()).toBeVisible()
  await assertNoGlobalOverflow(page)
  expect(JSON.parse(await scanAccessibility(page))).toEqual([])

  const queuedRow = page
    .getByRole('row')
    .filter({ hasText: 'citizen.hromada@example.test' })
  await expect(queuedRow).toBeVisible()
  await queuedRow.getByRole('button', { name: 'Історія' }).click()
  await expect(
    page.getByRole('heading', { name: 'petition-published' }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Скасувати' }).click()
  await expect(page.getByText('Запит скасовано.')).toBeVisible()
  await expect(
    page.locator('.request-detail').getByText('Скасовано', { exact: true }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Повторити доставку' }).click()
  await expect(page.getByText('Запит повернуто до черги.')).toBeVisible()
  await expect(
    page.locator('.request-detail').getByText('У черзі', { exact: true }),
  ).toBeVisible()

  const workflowSuppressionEmail = 'workflow-suppression@example.test'
  await page
    .getByRole('textbox', { name: 'Електронна пошта' })
    .fill(workflowSuppressionEmail)
  await page.getByRole('button', { name: 'Додати блокування' }).click()
  await expect(page.getByText('Блокування доставки додано.')).toBeVisible()
  const createdSuppressionRow = page
    .getByRole('row')
    .filter({ hasText: workflowSuppressionEmail })
  await expect(createdSuppressionRow).toBeVisible()
  await createdSuppressionRow.getByRole('button', { name: 'Зняти' }).click()
  await expect(page.getByText('Блокування знято.')).toBeVisible()
  await expect(createdSuppressionRow).toHaveCount(0)

  // The checked-in fixture remains active so this workflow restores the
  // deterministic seed state for subsequent serialized browser runs.
  const suppressionRow = page
    .getByRole('row')
    .filter({ hasText: 'opted-out.hromada@example.test' })
  await expect(suppressionRow).toBeVisible()
  diagnostics.assertClean()
})
