import { Buffer } from 'node:buffer'

import { expect, type Page, test } from '@playwright/test'

import { testMunicipality } from '../../../packages/database/src/test-municipality'
import {
  testMunicipalityObrii,
  testMunicipalityVeselka,
} from '../../../packages/database/src/test-municipality-fleet'

import {
  installBrowserDiagnostics,
  openDosvitPage,
  prepareDeterministicPage,
} from '../browser-contract'
import {
  adminOrigin,
  municipalityTenantOrigin,
  publicOrigin,
} from '../environment'

const veselkaAdminOrigin = municipalityTenantOrigin(
  testMunicipalityVeselka.hostname,
  'admin',
)
const obriiPublicOrigin = municipalityTenantOrigin(
  testMunicipalityObrii.hostname,
  'public',
)

type BrowserRole = 'admin' | 'manager' | 'member' | 'platform-operator'

const browserTokenEnvironmentNames = {
  admin: 'DOSVIT_BROWSER_REGRESSION_ADMIN_TOKEN',
  manager: 'DOSVIT_BROWSER_REGRESSION_MANAGER_TOKEN',
  member: 'DOSVIT_BROWSER_REGRESSION_MEMBER_TOKEN',
  'platform-operator': 'DOSVIT_BROWSER_REGRESSION_PLATFORM_OPERATOR_TOKEN',
} as const satisfies Readonly<Record<BrowserRole, string>>

const browserToken = (role: BrowserRole): string => {
  const name = browserTokenEnvironmentNames[role]
  const token = process.env[name]
  if (!token) {
    throw new Error(`${name} was not supplied by the Playwright config.`)
  }
  return token
}

const authenticateAs = async (page: Page, role: BrowserRole): Promise<void> => {
  await page.setExtraHTTPHeaders({
    authorization: `Bearer ${browserToken(role)}`,
  })
}

const waitForHydration = async (page: Page): Promise<void> => {
  await page.waitForLoadState('networkidle')
}

const handleConfirmation = async (
  page: Page,
  action: () => Promise<void>,
  decision: 'accept' | 'dismiss',
  expectedMessage: RegExp,
): Promise<void> => {
  const handled = new Promise<void>((resolve, reject) => {
    page.once('dialog', async (dialog) => {
      try {
        expect(dialog.type()).toBe('confirm')
        expect(dialog.message()).toMatch(expectedMessage)
        if (decision === 'accept') {
          await dialog.accept()
        } else {
          await dialog.dismiss()
        }
        resolve()
      } catch (error) {
        reject(error)
      }
    })
  })

  await action()
  await handled
}

test.describe
  .serial('retained feature workflow acceptance', () => {
    test.setTimeout(90_000)

    test('manager completes document CRUD, attachment upload, and unsaved-change protection', async ({
      page,
    }) => {
      const diagnostics = installBrowserDiagnostics(page)
      await prepareDeterministicPage(page)
      await authenticateAs(page, 'manager')
      await openDosvitPage(page, {
        origin: veselkaAdminOrigin,
        path: '/documents/new',
        surface: 'admin',
      })
      await waitForHydration(page)

      const title = `Браузерна перевірка документа · ${testMunicipalityVeselka.shortName}`
      const updatedTitle = `${title} · оновлено`
      const titleInput = page.getByRole('textbox', { name: 'Назва' })
      await titleInput.fill(title)

      await handleConfirmation(
        page,
        () => page.getByRole('link', { name: 'Скасувати' }).click(),
        'dismiss',
        /Є незбережені зміни/u,
      )
      await expect(page).toHaveURL(`${veselkaAdminOrigin}/documents/new`)
      await expect(titleInput).toHaveValue(title)

      await page.locator('input[type="file"]').setInputFiles({
        name: 'вигаданий-браузерний-додаток.txt',
        mimeType: 'text/plain',
        buffer: Buffer.from('DOSVIT fictional browser workflow attachment\n'),
      })
      await page.getByRole('button', { name: 'Завантажити й додати' }).click()
      await expect(
        page.getByText('Файл завантажено', { exact: true }),
      ).toBeVisible()
      await expect(
        page.getByText('вигаданий-браузерний-додаток.txt', { exact: true }),
      ).toBeVisible()

      await page.getByRole('button', { name: 'Зберегти чернетку' }).click()
      await expect(page).toHaveURL(`${veselkaAdminOrigin}/documents`)
      await page.getByRole('link', { name: title, exact: true }).click()
      await expect(
        page.getByRole('heading', { name: 'Документ' }),
      ).toBeVisible()

      await page.getByRole('textbox', { name: 'Назва' }).fill(updatedTitle)
      await page.getByRole('button', { name: 'Зберегти чернетку' }).click()
      await expect(page).toHaveURL(`${veselkaAdminOrigin}/documents`)

      const updatedLink = page.getByRole('link', {
        name: updatedTitle,
        exact: true,
      })
      const row = page.getByRole('row').filter({ has: updatedLink })
      await expect(row).toBeVisible()
      await handleConfirmation(
        page,
        () => row.getByRole('button', { name: 'Архівувати' }).click(),
        'accept',
        /Архівувати/u,
      )
      await expect(row.getByText('Архів', { exact: true })).toBeVisible()
      await handleConfirmation(
        page,
        () => row.getByRole('button', { name: 'Вилучити' }).click(),
        'accept',
        /Остаточно вилучити/u,
      )
      await expect(updatedLink).toHaveCount(0)
      diagnostics.assertClean()
    })

    test('municipality member submits the seeded active survey once', async ({
      page,
    }) => {
      const diagnostics = installBrowserDiagnostics(page)
      await prepareDeterministicPage(page)
      await authenticateAs(page, 'member')
      await openDosvitPage(page, {
        origin: publicOrigin,
        path: '/survey',
        surface: 'public',
      })
      await waitForHydration(page)

      const surveyTitle = `Майбутнє вигаданої площі · ${testMunicipality.name}`
      await page.getByRole('link', { name: surveyTitle, exact: true }).click()
      await expect(
        page.getByRole('heading', { name: surveyTitle }),
      ).toBeVisible()
      await page.getByLabel('Навчальний сад').check()
      await page.getByLabel('Лавки').check()
      await page
        .getByPlaceholder('Напишіть вашу відповідь')
        .fill('Повністю вигадана відповідь браузерної перевірки.')
      await page
        .getByLabel(/Погоджуюся на анонімне агреговане використання/u)
        .check()
      await page.getByRole('button', { name: 'Надіслати відповіді' }).click()

      await expect(
        page.getByRole('heading', { name: 'Вашу відповідь враховано' }),
      ).toBeVisible()
      diagnostics.assertClean()
    })

    test('manager hides and restores a seeded public-discussion comment', async ({
      page,
    }) => {
      const diagnostics = installBrowserDiagnostics(page)
      await prepareDeterministicPage(page)
      await authenticateAs(page, 'manager')
      await openDosvitPage(page, {
        origin: adminOrigin,
        path: '/public-discussions/moderation',
        surface: 'admin',
      })
      await waitForHydration(page)

      const card = page
        .locator('article')
        .filter({ hasText: 'Це синтетичний коментар без реальної особи.' })
      await expect(card.getByText('Видимий', { exact: true })).toBeVisible()
      await card.getByRole('button', { name: 'Приховати' }).click()
      await expect(card.getByText('Прихований', { exact: true })).toBeVisible()
      await card.getByRole('button', { name: 'Відновити' }).click()
      await expect(card.getByText('Видимий', { exact: true })).toBeVisible()
      diagnostics.assertClean()
    })

    test('admin configures and restores municipality feature navigation', async ({
      page,
    }) => {
      const diagnostics = installBrowserDiagnostics(page)
      await prepareDeterministicPage(page)
      await authenticateAs(page, 'admin')
      await openDosvitPage(page, {
        origin: veselkaAdminOrigin,
        path: '/settings/features',
        surface: 'admin',
      })
      await waitForHydration(page)

      await expect(
        page.getByRole('heading', { name: 'Модулі громади' }),
      ).toBeVisible()
      const featureName = 'Проєкти громади'
      const featureRow = page
        .locator('.feature-row')
        .filter({ has: page.getByRole('heading', { name: featureName }) })
      await expect(featureRow).toBeVisible()

      const setAdminNavigationEnabled = async (
        enabled: boolean,
      ): Promise<void> => {
        await featureRow.getByRole('button', { name: 'Навігація' }).click()
        const dialog = page.getByRole('dialog', {
          name: 'Навігація модуля',
        })
        const adminNavigation = dialog.getByRole('checkbox', {
          name: 'Показувати в обраному панелі керування',
        })
        await adminNavigation.setChecked(enabled)
        await dialog.getByRole('button', { name: 'Зберегти навігацію' }).click()
        await expect(dialog).toBeHidden()
        if (enabled) {
          await expect(featureRow).toContainText('в обраному панелі')
        } else {
          await expect(featureRow).not.toContainText('в обраному панелі')
        }
      }

      // Establish the seed baseline first so a Playwright retry converges even
      // when a previous attempt stopped between the two asserted mutations.
      await setAdminNavigationEnabled(false)
      await setAdminNavigationEnabled(true)
      await setAdminNavigationEnabled(false)
      diagnostics.assertClean()
    })

    test('manager updates and restores their staff profile', async ({
      page,
    }) => {
      const diagnostics = installBrowserDiagnostics(page)
      await prepareDeterministicPage(page)
      await authenticateAs(page, 'manager')
      await openDosvitPage(page, {
        origin: adminOrigin,
        path: '/staff-profile',
        surface: 'admin',
      })
      await waitForHydration(page)

      await expect(
        page.getByRole('heading', { name: 'Мій профіль працівника' }),
      ).toBeVisible()
      const position = page.getByRole('textbox', {
        name: 'Посада у громаді',
      })
      const savePosition = async (value: string): Promise<void> => {
        await position.fill(value)
        await page.getByRole('button', { name: 'Зберегти' }).click()
        await expect(
          page.getByText('Профіль працівника збережено.', { exact: true }),
        ).toBeVisible()
        await expect(position).toHaveValue(value)
      }

      if ((await position.inputValue()) !== '') {
        await savePosition('')
      }
      await savePosition('Координатор вигаданих браузерних перевірок')
      await savePosition('')
      diagnostics.assertClean()
    })

    test('platform operator updates and restores municipality branding', async ({
      page,
    }) => {
      const diagnostics = installBrowserDiagnostics(page)
      await prepareDeterministicPage(page)
      await authenticateAs(page, 'platform-operator')
      await openDosvitPage(page, {
        origin: adminOrigin,
        path: '/platform',
        surface: 'admin',
      })
      await waitForHydration(page)

      await expect(
        page.getByRole('heading', { name: 'Реєстр громад' }),
      ).toBeVisible()
      await page
        .locator('button.registry-item')
        .filter({ hasText: testMunicipality.shortName })
        .click()
      await expect(
        page.getByRole('heading', { name: testMunicipality.name }),
      ).toBeVisible()

      const brandingSection = page
        .locator('details.registry-section')
        .filter({ hasText: 'Брендинг' })
      await brandingSection.locator('summary').click()
      const metaTitle = brandingSection.getByLabel('Meta title')
      const saveMetaTitle = async (value: string): Promise<void> => {
        await metaTitle.fill(value)
        await brandingSection
          .getByRole('button', { name: 'Зберегти брендинг' })
          .click()
        await expect(
          page.getByText('Метадані брендингу збережено.', { exact: true }),
        ).toBeVisible()
        await expect(metaTitle).toHaveValue(value)
      }

      const baselineTitle = testMunicipality.branding.metaTitle
      if ((await metaTitle.inputValue()) !== baselineTitle) {
        await saveMetaTitle(baselineTitle)
      }
      await saveMetaTitle(`${baselineTitle} · браузерна перевірка`)
      await saveMetaTitle(baselineTitle)
      diagnostics.assertClean()
    })

    test('admin manages a team through the durable membership journal', async ({
      page,
    }) => {
      const diagnostics = installBrowserDiagnostics(page)
      await prepareDeterministicPage(page)
      await authenticateAs(page, 'admin')
      await openDosvitPage(page, {
        origin: adminOrigin,
        path: '/team',
        surface: 'admin',
      })
      await waitForHydration(page)

      await expect(
        page.getByRole('heading', { name: 'Команда громади' }),
      ).toBeVisible()
      const memberName = 'Вигаданий учасник браузерної перевірки'
      const memberRow = page.locator('.member-row').filter({
        has: page.getByRole('heading', { name: memberName }),
      })
      const role = memberRow.getByLabel(`Нова роль для ${memberName}`)
      const changeRole = async (
        option: 'Менеджер' | 'Учасник',
      ): Promise<void> => {
        await role.selectOption({ label: option })
        const changeButton = memberRow.getByRole('button', {
          name: 'Змінити роль',
        })
        if (!(await changeButton.isEnabled())) return

        await changeButton.click()
        await expect(
          page.getByText('Роль учасника оновлено.', { exact: true }),
        ).toBeVisible()
        await expect(
          memberRow.locator('.member-row__current-role strong'),
        ).toHaveText(option)
      }

      await changeRole('Учасник')
      await changeRole('Менеджер')
      await changeRole('Учасник')

      const invitationEmail = 'browser-membership@example.test'
      await page.getByLabel('Електронна пошта').fill(invitationEmail)
      await page.getByRole('button', { name: 'Надіслати запрошення' }).click()
      await expect(
        page.getByText(`Запрошення для ${invitationEmail} надіслано.`, {
          exact: true,
        }),
      ).toBeVisible()

      const invitationRow = page
        .locator('.invitation-row')
        .filter({ hasText: invitationEmail })
      await expect(
        invitationRow.getByText('Очікує', { exact: true }),
      ).toBeVisible()
      await invitationRow.getByRole('button', { name: 'Відкликати' }).click()
      await expect(
        page.getByText('Запрошення відкликано.', { exact: true }),
      ).toBeVisible()
      await expect(
        invitationRow.getByText('Відкликано', { exact: true }),
      ).toBeVisible()
      diagnostics.assertClean()
    })

    test('disabled features and manager-only scope boundaries deny access', async ({
      page,
    }) => {
      const diagnostics = installBrowserDiagnostics(page, {
        allowedMessages: [
          /^console\.error: Failed to load resource: the server responded with a status of (403|404) \((Forbidden|Not Found|Server Error)\)$/u,
          /^console\.warning: An iframe which has both allow-scripts and allow-same-origin for its sandbox attribute can escape its sandboxing\.$/u,
          /^console\.warning: \[NUXT_E1005\] Error caught during app initialization\.[\s\S]*$/u,
        ],
      })
      await prepareDeterministicPage(page)
      await authenticateAs(page, 'member')
      await openDosvitPage(page, {
        origin: obriiPublicOrigin,
        path: '/survey',
        surface: 'public',
        expectedStatus: 404,
        shellSelector: '.public-error',
        mainSelector: '.public-error',
      })
      await expect(
        page.getByRole('heading', { name: 'Сторінку не знайдено' }),
      ).toBeVisible()
      expect(
        testMunicipalityObrii.disabledFeatures.map(({ key }) => key),
      ).toContain('survey')

      await authenticateAs(page, 'manager')
      await openDosvitPage(page, {
        origin: adminOrigin,
        path: '/settings/features',
        surface: 'admin',
        expectedStatus: 403,
        shellSelector: '.admin-error',
        mainSelector: '.admin-error',
      })
      await expect(
        page.getByRole('heading', { name: 'Недостатньо прав' }),
      ).toBeVisible()
      diagnostics.assertClean()
    })
  })
