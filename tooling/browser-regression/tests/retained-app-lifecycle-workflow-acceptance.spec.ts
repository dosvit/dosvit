import { expect, type Page, test } from '@playwright/test'

import { testMunicipality } from '../../../packages/database/src/test-municipality'

import {
  installBrowserDiagnostics,
  openDosvitPage,
  prepareDeterministicPage,
} from '../browser-contract'
import { adminOrigin, publicOrigin } from '../environment'

const managerToken = (): string => {
  const name = 'DOSVIT_BROWSER_REGRESSION_MANAGER_TOKEN'
  const token = process.env[name]
  if (!token) {
    throw new Error(`${name} was not supplied by the Playwright config.`)
  }
  return token
}

const authenticateAsManager = async (page: Page): Promise<void> => {
  await page.setExtraHTTPHeaders({
    authorization: `Bearer ${managerToken()}`,
  })
}

const waitForHydration = async (page: Page): Promise<void> => {
  await page.waitForLoadState('networkidle')
}

const handleConfirmation = async (
  page: Page,
  action: () => Promise<void>,
  expectedMessage: RegExp,
): Promise<void> => {
  const handled = new Promise<void>((resolve, reject) => {
    page.once('dialog', async (dialog) => {
      try {
        expect(dialog.type()).toBe('confirm')
        expect(dialog.message()).toMatch(expectedMessage)
        await dialog.accept()
        resolve()
      } catch (error) {
        reject(error)
      }
    })
  })

  await action()
  await handled
}

const seededRecords = {
  appeal: '91000000-0000-4000-8000-000000000501',
  draftVacancy: '94000000-0000-4000-8000-000000000404',
  pendingPetition: '85000000-0000-4000-8000-000000000100',
} as const

test.describe
  .serial('retained app lifecycle acceptance', () => {
    test.setTimeout(90_000)

    test('manager creates, publishes, projects, archives, and removes a static page', async ({
      page,
    }) => {
      const diagnostics = installBrowserDiagnostics(page)
      await prepareDeterministicPage(page)
      await authenticateAsManager(page)
      await openDosvitPage(page, {
        origin: adminOrigin,
        path: '/static-pages/new',
        surface: 'admin',
      })
      await waitForHydration(page)

      const title = `Браузерна lifecycle-сторінка · ${testMunicipality.name}`
      const slug = 'browser-e2e-static-page-lifecycle'
      const body =
        'Повністю вигаданий текст браузерної перевірки публічної сторінки.'

      await page.getByRole('textbox', { name: 'Назва сторінки' }).fill(title)
      await page.getByRole('textbox', { name: 'Slug' }).fill(slug)
      await page
        .getByRole('textbox', { name: 'Редактор форматованого тексту' })
        .fill(body)
      await page.getByRole('button', { name: 'Створити сторінку' }).click()

      await expect(page).toHaveURL(`${adminOrigin}/static-pages`)
      const pageLink = page.getByRole('link', { name: title, exact: true })
      const row = page.getByRole('row').filter({ has: pageLink })
      await expect(row.getByText('Чернетка', { exact: true })).toBeVisible()

      await row.getByRole('button', { name: 'Опублікувати' }).click()
      await expect(row.getByText('Опубліковано', { exact: true })).toBeVisible()

      await openDosvitPage(page, {
        origin: publicOrigin,
        path: `/useful-info/${slug}`,
        surface: 'public',
      })
      await waitForHydration(page)
      await expect(page.getByRole('heading', { name: title })).toBeVisible()
      await expect(page.getByText(body, { exact: true })).toBeVisible()

      await openDosvitPage(page, {
        origin: adminOrigin,
        path: '/static-pages',
        surface: 'admin',
      })
      await waitForHydration(page)
      const persistedPageLink = page.getByRole('link', {
        name: title,
        exact: true,
      })
      const persistedRow = page
        .getByRole('row')
        .filter({ has: persistedPageLink })
      await expect(
        persistedRow.getByText('Опубліковано', { exact: true }),
      ).toBeVisible()

      await handleConfirmation(
        page,
        () => persistedRow.getByRole('button', { name: 'В архів' }).click(),
        /Архівувати сторінку/u,
      )
      await expect(
        persistedRow.getByText('Архів', { exact: true }),
      ).toBeVisible()
      await handleConfirmation(
        page,
        () => persistedRow.getByRole('button', { name: 'Видалити' }).click(),
        /Остаточно видалити архівну сторінку/u,
      )
      await expect(persistedPageLink).toHaveCount(0)
      diagnostics.assertClean()
    })

    test('manager advances a public appeal through responsibility and resolution', async ({
      page,
    }) => {
      const diagnostics = installBrowserDiagnostics(page)
      await prepareDeterministicPage(page)
      await authenticateAsManager(page)
      await openDosvitPage(page, {
        origin: adminOrigin,
        path: `/appeals/${seededRecords.appeal}`,
        surface: 'admin',
      })
      await waitForHydration(page)

      const badges = page.locator('.appeal-admin-detail__badges')
      const statusSelect = page.getByLabel('Новий стан')
      const responsibleSelect = page.getByLabel(
        'Відповідальний підрозділ або підприємство',
      )
      const reasonInput = page.getByLabel('Службова примітка')
      const firstReason =
        'Вигаданий перехід браузерної перевірки до відповідального.'
      const resolutionReason =
        'Вигаданий перехід браузерної перевірки до завершення.'
      const response =
        'Повністю вигадана офіційна відповідь браузерної перевірки.'

      await expect(
        badges.getByText('На розгляді', { exact: true }),
      ).toBeVisible()
      await statusSelect.selectOption({ label: 'Потребує дії' })
      await responsibleSelect.selectOption({ index: 1 })
      const responsibleLabel = (
        await responsibleSelect.locator('option:checked').innerText()
      ).trim()
      expect(responsibleLabel).not.toBe('')
      await reasonInput.fill(firstReason)
      await page.getByRole('button', { name: 'Провести перехід' }).click()

      await expect(
        page.getByText('Стан звернення оновлено й записано в історію.', {
          exact: true,
        }),
      ).toBeVisible()
      await expect(
        badges.getByText('Потребує дії', { exact: true }),
      ).toBeVisible()
      const latestHistory = page
        .locator('.appeal-admin-detail__history li')
        .first()
      await expect(
        latestHistory.getByText('Потребує дії', { exact: true }),
      ).toBeVisible()
      await expect(
        latestHistory.getByText(firstReason, { exact: true }),
      ).toBeVisible()

      await statusSelect.selectOption({ label: 'Вирішено' })
      await responsibleSelect.selectOption({ index: 1 })
      await reasonInput.fill(resolutionReason)
      await page
        .getByRole('checkbox', {
          name: 'Додати або замінити офіційну відповідь',
        })
        .check()
      await page
        .getByRole('textbox', { name: 'Редактор форматованого тексту' })
        .fill(response)
      await page.getByRole('button', { name: 'Провести перехід' }).click()

      await expect(badges.getByText('Вирішено', { exact: true })).toBeVisible()
      await expect(
        page.locator('.appeal-admin-detail__response').getByText(response, {
          exact: true,
        }),
      ).toBeVisible()
      await expect(
        page
          .locator('.appeal-admin-detail__history li')
          .first()
          .getByText(resolutionReason, { exact: true }),
      ).toBeVisible()

      await openDosvitPage(page, {
        origin: publicOrigin,
        path: `/appeals/list/${seededRecords.appeal}`,
        surface: 'public',
      })
      await waitForHydration(page)
      await expect(
        page.locator('.appeal-detail__identity').getByText('Вирішено', {
          exact: true,
        }),
      ).toBeVisible()
      await expect(
        page.locator('.appeal-detail__response').getByText(response, {
          exact: true,
        }),
      ).toBeVisible()
      const responsibleFact = page
        .locator('.appeal-detail__layout > aside > div')
        .filter({
          has: page.getByText('Відповідальний підрозділ', { exact: true }),
        })
      await expect(responsibleFact).toContainText(responsibleLabel)
      diagnostics.assertClean()
    })

    test('manager publishes a moderated petition into the public signature lifecycle', async ({
      page,
    }) => {
      const diagnostics = installBrowserDiagnostics(page)
      await prepareDeterministicPage(page)
      await authenticateAsManager(page)
      await openDosvitPage(page, {
        origin: adminOrigin,
        path: `/petitions/${seededRecords.pendingPetition}`,
        surface: 'admin',
      })
      await waitForHydration(page)

      const title = 'Вигадана петиція на модерації'
      await expect(page.getByRole('heading', { name: title })).toBeVisible()
      await expect(
        page.getByText('На модерації', { exact: true }),
      ).toBeVisible()
      await page.getByRole('button', { name: 'Почати збір підписів' }).click()

      await expect(
        page.getByText('Петицію оприлюднено, збір підписів розпочато.', {
          exact: true,
        }),
      ).toBeVisible()
      await expect(
        page.getByText('Збір підписів', { exact: true }),
      ).toBeVisible()

      await openDosvitPage(page, {
        origin: publicOrigin,
        path: `/petitions/show/${seededRecords.pendingPetition}`,
        surface: 'public',
      })
      await waitForHydration(page)
      await expect(page.getByRole('heading', { name: title })).toBeVisible()
      await expect(
        page.locator('.petition-detail__meta').getByText('Збір підписів', {
          exact: true,
        }),
      ).toBeVisible()
      await expect(
        page.getByRole('heading', { name: 'Підписати петицію' }),
      ).toBeVisible()
      diagnostics.assertClean()
    })

    test('manager publishes, archives, and restores a vacancy with public projection', async ({
      page,
    }) => {
      const diagnostics = installBrowserDiagnostics(page)
      await prepareDeterministicPage(page)
      await authenticateAsManager(page)
      await openDosvitPage(page, {
        origin: adminOrigin,
        path: '/jobs',
        surface: 'admin',
      })
      await waitForHydration(page)

      const title = `Чернетка вигаданої вакансії · ${testMunicipality.name}`
      const vacancyLink = page.getByRole('link', { name: title, exact: true })
      const row = page.getByRole('row').filter({ has: vacancyLink })
      await expect(row.getByText('Чернетка', { exact: true })).toBeVisible()

      await row.getByRole('button', { name: 'Опублікувати' }).click()
      await expect(
        page.getByText('Вакансію опубліковано.', { exact: true }),
      ).toBeVisible()
      await expect(row.getByText('Опублікована', { exact: true })).toBeVisible()

      await openDosvitPage(page, {
        origin: publicOrigin,
        path: `/jobs/show/${seededRecords.draftVacancy}`,
        surface: 'public',
      })
      await waitForHydration(page)
      await expect(page.getByRole('heading', { name: title })).toBeVisible()
      await expect(
        page.getByText('Прийом заявок відкрито', { exact: true }),
      ).toBeVisible()

      await openDosvitPage(page, {
        origin: adminOrigin,
        path: '/jobs',
        surface: 'admin',
      })
      await waitForHydration(page)
      const persistedVacancyLink = page.getByRole('link', {
        name: title,
        exact: true,
      })
      const persistedRow = page
        .getByRole('row')
        .filter({ has: persistedVacancyLink })
      await persistedRow.getByRole('button', { name: 'В архів' }).click()
      await expect(
        page.getByText('Вакансію перенесено до архіву.', { exact: true }),
      ).toBeVisible()
      await expect(
        persistedRow.getByText('В архіві', { exact: true }),
      ).toBeVisible()

      await persistedRow.getByRole('button', { name: 'Відновити' }).click()
      await expect(
        page.getByText('Вакансію відновлено та опубліковано.', { exact: true }),
      ).toBeVisible()
      await expect(
        persistedRow.getByText('Опублікована', { exact: true }),
      ).toBeVisible()

      await page.reload({ waitUntil: 'domcontentloaded' })
      await waitForHydration(page)
      await expect(
        page
          .getByRole('row')
          .filter({
            has: page.getByRole('link', { name: title, exact: true }),
          })
          .getByText('Опублікована', { exact: true }),
      ).toBeVisible()
      diagnostics.assertClean()
    })
  })
