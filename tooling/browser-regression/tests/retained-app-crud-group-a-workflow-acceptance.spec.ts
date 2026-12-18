import { expect, type Locator, type Page, test } from '@playwright/test'

import { testMunicipality } from '../../../packages/database/src/test-municipality'

import {
  authenticateBrowserPage,
  installBrowserDiagnostics,
  openDosvitPage,
  prepareDeterministicPage,
} from '../browser-contract'
import { adminOrigin, publicOrigin } from '../environment'

const waitForHydration = async (page: Page): Promise<void> => {
  await page.waitForLoadState('networkidle')
}

const openAdminPage = async (page: Page, path: string): Promise<void> => {
  await openDosvitPage(page, {
    origin: adminOrigin,
    path,
    surface: 'admin',
  })
  await waitForHydration(page)
}

const openPublicPage = async (page: Page, path: string): Promise<void> => {
  await openDosvitPage(page, {
    origin: publicOrigin,
    path,
    surface: 'public',
  })
  await waitForHydration(page)
}

const acceptConfirmation = async (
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
        await dialog.dismiss().catch(() => undefined)
        reject(error)
      }
    })
  })

  await action()
  await handled
}

const dismissConfirmation = async (
  page: Page,
  action: () => Promise<void>,
  expectedMessage: RegExp,
): Promise<void> => {
  const handled = new Promise<void>((resolve, reject) => {
    page.once('dialog', async (dialog) => {
      try {
        expect(dialog.type()).toBe('confirm')
        expect(dialog.message()).toMatch(expectedMessage)
        await dialog.dismiss()
        resolve()
      } catch (error) {
        await dialog.dismiss().catch(() => undefined)
        reject(error)
      }
    })
  })

  await action()
  await handled
}

const selectComboboxOption = async (
  page: Page,
  fieldName: string,
  optionName: string,
): Promise<void> => {
  await page.getByRole('combobox', { name: fieldName }).click()
  await page.getByRole('option', { name: optionName, exact: true }).click()
}

type LifecycleCleanup = {
  readonly path: string
  readonly title: string
  readonly archiveButtonName: string
  readonly archiveMessage: RegExp
  readonly deleteButtonName: string
  readonly deleteMessage: RegExp
}

/**
 * Removes a deterministic workflow record through the same lifecycle controls
 * an operator uses. Running this before and after a test makes a Playwright
 * retry converge even when the previous attempt stopped after persistence.
 */
const removeTestLifecycleRecords = async (
  page: Page,
  cleanup: LifecycleCleanup,
): Promise<void> => {
  await openAdminPage(page, cleanup.path)
  const matchingRows = page.getByRole('row').filter({
    has: page.getByText(cleanup.title, { exact: true }),
  })

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const matchingCount = await matchingRows.count()
    if (matchingCount === 0) break
    const row = matchingRows.first()
    const archive = row.getByRole('button', {
      name: cleanup.archiveButtonName,
      exact: true,
    })
    if ((await archive.count()) > 0) {
      await acceptConfirmation(
        page,
        () => archive.click(),
        cleanup.archiveMessage,
      )
    }

    const remove = row.getByRole('button', {
      name: cleanup.deleteButtonName,
      exact: true,
    })
    await expect(remove).toBeVisible()
    await acceptConfirmation(page, () => remove.click(), cleanup.deleteMessage)
    await expect(matchingRows).toHaveCount(matchingCount - 1)
  }

  await expect(matchingRows).toHaveCount(0)
}

const removeTestLinks = async (page: Page, label: string): Promise<void> => {
  await openAdminPage(page, '/links')
  const matchingItems = page.locator('.links-admin__list li').filter({
    has: page.getByText(label, { exact: true }),
  })

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const matchingCount = await matchingItems.count()
    if (matchingCount === 0) break
    const item = matchingItems.first()
    await acceptConfirmation(
      page,
      () => item.getByRole('button', { name: 'Видалити' }).click(),
      /Видалити/u,
    )
    await expect(matchingItems).toHaveCount(matchingCount - 1)
  }

  await expect(matchingItems).toHaveCount(0)
}

const rowWithTitle = (page: Page, title: string): Locator =>
  page.getByRole('row').filter({
    has: page.getByText(title, { exact: true }),
  })

const seededRecords = {
  communityDepartment: '21000000-0000-4000-8000-000000000002',
  enterprise: '30000000-0000-4000-8000-000000000011',
} as const

test.describe
  .serial('retained app CRUD acceptance · group A', () => {
    test.setTimeout(90_000)

    test.beforeEach(async ({ page }) => {
      await prepareDeterministicPage(page)
      await authenticateBrowserPage(page, 'manager')
    })

    test('manager creates, publishes, projects, archives, and removes a broadcast', async ({
      page,
    }) => {
      const diagnostics = installBrowserDiagnostics(page)
      const title = `Браузерна оглядова трансляція · ${testMunicipality.shortName}`
      const description =
        'Повністю вигадана трансляція для перевірки публічного проєктування.'
      const cleanup = {
        path: '/broadcasts',
        title,
        archiveButtonName: 'Архівувати',
        archiveMessage: /Архівувати/u,
        deleteButtonName: 'Видалити',
        deleteMessage: /Безповоротно видалити/u,
      } satisfies LifecycleCleanup

      await removeTestLifecycleRecords(page, cleanup)
      await openAdminPage(page, '/broadcasts/new/surveillance')
      const titleInput = page.getByLabel('Заголовок')
      await titleInput.fill(title)
      await dismissConfirmation(
        page,
        () => page.getByRole('link', { name: 'До списку' }).click(),
        /Є незбережені зміни/u,
      )
      await expect(page).toHaveURL(`${adminOrigin}/broadcasts/new/surveillance`)
      await expect(titleInput).toHaveValue(title)
      await page.getByLabel('Опис').fill(description)
      await page.getByLabel('YouTube URL або ID').fill('dQw4w9WgXcQ')
      await page.getByLabel('Дата й час трансляції').fill('2027-06-16T10:00')
      await page.getByRole('button', { name: 'Зберегти' }).click()

      await expect(page).toHaveURL(`${adminOrigin}/broadcasts`)
      const row = rowWithTitle(page, title)
      await expect(row.getByText('Чернетка', { exact: true })).toBeVisible()
      const editHref = await row
        .getByRole('link', { name: 'Редагувати' })
        .getAttribute('href')
      expect(editHref).toMatch(/^\/broadcasts\/[0-9a-f-]+$/u)
      if (!editHref) {
        throw new Error('Created broadcast edit route is missing.')
      }

      await row.getByRole('button', { name: 'Опублікувати' }).click()
      await expect(row.getByText('Опубліковано', { exact: true })).toBeVisible()

      await openPublicPage(page, editHref)
      await expect(page.getByRole('heading', { name: title })).toBeVisible()
      await expect(page.getByText(description, { exact: true })).toBeVisible()
      await expect(
        page.getByRole('link', { name: /Відкрити відео на YouTube/u }),
      ).toHaveAttribute('href', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ')

      await removeTestLifecycleRecords(page, cleanup)
      diagnostics.assertClean()
    })

    test('manager creates, publishes, projects, archives, and removes a calendar event', async ({
      page,
    }) => {
      const diagnostics = installBrowserDiagnostics(page)
      const title = `Браузерна подія календаря · ${testMunicipality.shortName}`
      const slug = 'browser-e2e-calendar-event'
      const body = 'Повністю вигадана подія для перевірки календаря у браузері.'
      const cleanup = {
        path: '/calendar',
        title,
        archiveButtonName: 'В архів',
        archiveMessage: /Архівувати/u,
        deleteButtonName: 'Видалити',
        deleteMessage: /Безповоротно видалити/u,
      } satisfies LifecycleCleanup

      await removeTestLifecycleRecords(page, cleanup)
      await openAdminPage(page, '/calendar/new')
      const titleInput = page.getByLabel('Назва')
      await titleInput.fill(title)
      await dismissConfirmation(
        page,
        () => page.getByRole('link', { name: 'До списку' }).click(),
        /Є незбережені зміни/u,
      )
      await expect(page).toHaveURL(`${adminOrigin}/calendar/new`)
      await expect(titleInput).toHaveValue(title)
      await page.getByLabel('Slug').fill(slug)
      await page.getByLabel('Початок').fill('2027-06-15T10:00')
      await page.getByLabel('Завершення').fill('2027-06-15T11:30')
      await page
        .getByRole('textbox', { name: 'Редактор форматованого тексту' })
        .fill(body)
      await page.getByRole('button', { name: 'Створити чернетку' }).click()

      await expect(page).toHaveURL(`${adminOrigin}/calendar`)
      const row = rowWithTitle(page, title)
      await expect(row.getByText('Чернетка', { exact: true })).toBeVisible()
      await row.getByRole('button', { name: 'Опублікувати' }).click()
      await expect(row.getByText('Опубліковано', { exact: true })).toBeVisible()

      await openPublicPage(page, `/calendar/${slug}`)
      await expect(page.getByRole('heading', { name: title })).toBeVisible()
      await expect(page.getByText(body, { exact: true })).toBeVisible()

      await removeTestLifecycleRecords(page, cleanup)
      diagnostics.assertClean()
    })

    test('manager updates and restores a community-structure unit with public projection', async ({
      page,
    }) => {
      const diagnostics = installBrowserDiagnostics(page)
      const baseline =
        'Тестовий структурний підрозділ без зв’язку з реальною установою.'
      const changed =
        'Тестовий структурний підрозділ, перевірений браузерним сценарієм.'
      const editPath = `/community-structure/${seededRecords.communityDepartment}`

      const saveDescription = async (value: string): Promise<void> => {
        await openAdminPage(page, editPath)
        const description = page.getByLabel('Опис', { exact: true })
        if ((await description.inputValue()) === value) return
        await description.fill(value)
        await page.getByRole('button', { name: 'Зберегти зміни' }).click()
        await expect(page).toHaveURL(`${adminOrigin}/community-structure`)
      }

      await saveDescription(baseline)
      await openAdminPage(page, editPath)
      const changedDescription = page.getByLabel('Опис', { exact: true })
      await changedDescription.fill(changed)
      await dismissConfirmation(
        page,
        () => page.getByRole('link', { name: 'До списку' }).click(),
        /Є незбережені зміни/u,
      )
      await expect(page).toHaveURL(`${adminOrigin}${editPath}`)
      await expect(changedDescription).toHaveValue(changed)
      await page.getByRole('button', { name: 'Зберегти зміни' }).click()
      await expect(page).toHaveURL(`${adminOrigin}/community-structure`)
      await openPublicPage(page, '/cc-structure/unit/vykonavchyi-komitet')
      await expect(
        page.getByRole('heading', {
          name: 'Вигаданий виконавчий комітет',
        }),
      ).toBeVisible()
      await expect(page.getByText(changed, { exact: true })).toBeVisible()
      await saveDescription(baseline)
      diagnostics.assertClean()
    })

    test('manager updates and restores the public economic-profile projection', async ({
      page,
    }) => {
      const diagnostics = installBrowserDiagnostics(page)
      const baselineYear = '1648'
      const changedYear = '1649'

      const saveFoundationYear = async (value: string): Promise<void> => {
        await openAdminPage(page, '/economic-profile/general')
        const input = page.getByLabel('Рік заснування')
        if ((await input.inputValue()) === value) return
        await input.fill(value)
        await page.getByRole('button', { name: 'Зберегти зміст' }).click()
        await expect(
          page.getByText('Секцію збережено.', { exact: true }),
        ).toBeVisible()
        await expect(input).toHaveValue(value)
      }

      await saveFoundationYear(baselineYear)
      await openAdminPage(page, '/economic-profile/general')
      const changedFoundationYear = page.getByLabel('Рік заснування')
      await changedFoundationYear.fill(changedYear)
      await dismissConfirmation(
        page,
        () => page.getByRole('link', { name: 'Усі секції' }).click(),
        /Є незбережені зміни/u,
      )
      await expect(page).toHaveURL(`${adminOrigin}/economic-profile/general`)
      await expect(changedFoundationYear).toHaveValue(changedYear)
      await page.getByRole('button', { name: 'Зберегти зміст' }).click()
      await expect(
        page.getByText('Секцію збережено.', { exact: true }),
      ).toBeVisible()
      await openPublicPage(page, '/economic-profile')
      const foundationMetric = page.locator('.profile-metrics > div').filter({
        has: page.getByText('Рік заснування', { exact: true }),
      })
      await expect(foundationMetric.locator('dd')).toHaveText(/1\s*649/u)
      await saveFoundationYear(baselineYear)
      diagnostics.assertClean()
    })

    test('manager updates and restores an enterprise with public projection', async ({
      page,
    }) => {
      const diagnostics = installBrowserDiagnostics(page)
      const baseline =
        'Повністю вигадане підприємство для повторюваних тестів DOSVIT.'
      const changed =
        'Повністю вигадане підприємство, перевірене браузерним сценарієм.'
      const editPath = `/enterprises/${seededRecords.enterprise}`

      const saveDescription = async (value: string): Promise<void> => {
        await openAdminPage(page, editPath)
        const identitySection = page.locator('section').filter({
          has: page.getByRole('heading', {
            name: 'Ідентичність і класифікація',
          }),
        })
        const description = identitySection.getByLabel('Опис', { exact: true })
        if ((await description.inputValue()) === value) return
        await description.fill(value)
        await page.getByRole('button', { name: 'Зберегти зміни' }).click()
        await expect(page).toHaveURL(`${adminOrigin}/enterprises`)
      }

      await saveDescription(baseline)
      await openAdminPage(page, editPath)
      const changedIdentitySection = page.locator('section').filter({
        has: page.getByRole('heading', {
          name: 'Ідентичність і класифікація',
        }),
      })
      const changedDescription = changedIdentitySection.getByLabel('Опис', {
        exact: true,
      })
      await changedDescription.fill(changed)
      await dismissConfirmation(
        page,
        () => page.getByRole('link', { name: 'Скасувати' }).click(),
        /Є незбережені зміни/u,
      )
      await expect(page).toHaveURL(`${adminOrigin}${editPath}`)
      await expect(changedDescription).toHaveValue(changed)
      await page.getByRole('button', { name: 'Зберегти зміни' }).click()
      await expect(page).toHaveURL(`${adminOrigin}/enterprises`)
      await openPublicPage(
        page,
        '/enterprises-registry/testove-pidpryiemstvo-hromada',
      )
      await expect(
        page.getByRole('heading', {
          name: `Тестове підприємство · ${testMunicipality.name}`,
        }),
      ).toBeVisible()
      await expect(page.getByText(changed, { exact: true })).toBeVisible()
      await saveDescription(baseline)
      diagnostics.assertClean()
    })

    test('manager publishes and restores the seeded investment-project draft', async ({
      page,
    }) => {
      const diagnostics = installBrowserDiagnostics(page)
      const title = `Майбутня тестова чернетка · ${testMunicipality.name}`

      await openAdminPage(page, '/invest-projects')
      let row = rowWithTitle(page, title)
      const restore = row.getByRole('button', { name: 'Відновити' })
      if ((await restore.count()) > 0) {
        await acceptConfirmation(page, () => restore.click(), /відновити/u)
      }
      const unpublish = row.getByRole('button', { name: 'Зняти' })
      if ((await unpublish.count()) > 0) {
        await acceptConfirmation(page, () => unpublish.click(), /зняти/u)
      }
      await expect(row.getByText('Чернетка', { exact: true })).toBeVisible()

      await acceptConfirmation(
        page,
        () => row.getByRole('button', { name: 'Опублікувати' }).click(),
        /опублікувати/u,
      )
      await expect(row.getByText('Опубліковано', { exact: true })).toBeVisible()

      await openPublicPage(page, '/invest-projects/maibutnia-chernetka')
      await expect(page.getByRole('heading', { name: title })).toBeVisible()
      await expect(
        page.getByText(
          'Це повністю вигаданий інвестиційний проєкт для повторюваних тестів.',
          { exact: true },
        ),
      ).toBeVisible()

      await openAdminPage(page, '/invest-projects')
      row = rowWithTitle(page, title)
      await acceptConfirmation(
        page,
        () => row.getByRole('button', { name: 'Зняти' }).click(),
        /зняти з публікації/u,
      )
      await expect(row.getByText('Чернетка', { exact: true })).toBeVisible()
      diagnostics.assertClean()
    })

    test('manager creates, projects, toggles, and removes an external link', async ({
      page,
    }) => {
      const diagnostics = installBrowserDiagnostics(page)
      const label = `Браузерний сервіс · ${testMunicipality.shortName}`
      const url = 'https://browser-links.example.test/catalogue'

      await removeTestLinks(page, label)
      const labelInput = page.getByLabel('Назва українською')
      await labelInput.fill(label)
      await dismissConfirmation(
        page,
        () => page.getByRole('link', { name: 'Огляд', exact: true }).click(),
        /Є незбережені зміни/u,
      )
      await expect(page).toHaveURL(`${adminOrigin}/links`)
      await expect(labelInput).toHaveValue(label)
      await page.getByLabel('Абсолютна HTTP(S) адреса').fill(url)
      await page.getByRole('button', { name: 'Створити посилання' }).click()
      const item = page.locator('.links-admin__list li').filter({
        has: page.getByText(label, { exact: true }),
      })
      await expect(item.getByText('Активне', { exact: true })).toBeVisible()

      await openPublicPage(page, '/links')
      await expect(
        page.getByRole('link', {
          name: `${label} (відкриється в новій вкладці)`,
        }),
      ).toHaveAttribute('href', url)

      await openAdminPage(page, '/links')
      const persistedItem = page.locator('.links-admin__list li').filter({
        has: page.getByText(label, { exact: true }),
      })
      await persistedItem.getByRole('button', { name: 'Вимкнути' }).click()
      await expect(
        persistedItem.getByText('Неактивне', { exact: true }),
      ).toBeVisible()
      await persistedItem.getByRole('button', { name: 'Увімкнути' }).click()
      await expect(
        persistedItem.getByText('Активне', { exact: true }),
      ).toBeVisible()
      await removeTestLinks(page, label)
      diagnostics.assertClean()
    })

    test('manager creates, publishes, projects, archives, and removes a news article with unsaved-change protection', async ({
      page,
    }) => {
      const diagnostics = installBrowserDiagnostics(page)
      const title = `Браузерна новина · ${testMunicipality.shortName}`
      const slug = 'browser-e2e-news-lifecycle'
      const teaser = 'Повністю вигаданий короткий анонс браузерної новини.'
      const body =
        'Повністю вигаданий текст новини для перевірки публічної проєкції.'
      const cleanup = {
        path: '/news',
        title,
        archiveButtonName: 'Архів',
        archiveMessage: /Архівувати/u,
        deleteButtonName: 'Видалити',
        deleteMessage: /Безповоротно видалити/u,
      } satisfies LifecycleCleanup

      await removeTestLifecycleRecords(page, cleanup)
      await openAdminPage(page, '/news/new')
      const titleInput = page.getByRole('textbox', {
        name: /^Заголовок/u,
      })
      await titleInput.fill(title)
      await dismissConfirmation(
        page,
        () => page.getByRole('link', { name: 'До списку' }).click(),
        /Є незбережені зміни/u,
      )
      await expect(page).toHaveURL(`${adminOrigin}/news/new`)
      await expect(titleInput).toHaveValue(title)

      await page.getByLabel('Slug').fill(slug)
      await page.getByLabel('Короткий анонс').fill(teaser)
      await page
        .getByRole('textbox', { name: 'Редактор форматованого тексту' })
        .fill(body)
      await page.getByRole('button', { name: 'Створити чернетку' }).click()

      await expect(page).toHaveURL(`${adminOrigin}/news`)
      const row = rowWithTitle(page, title)
      await expect(row.getByText('Чернетка', { exact: true })).toBeVisible()
      await row.getByRole('button', { name: 'Опублікувати' }).click()
      await expect(row.getByText('Опубліковано', { exact: true })).toBeVisible()

      await openPublicPage(page, `/news/${slug}`)
      await expect(page.getByRole('heading', { name: title })).toBeVisible()
      await expect(page.getByText(teaser, { exact: true })).toBeVisible()
      await expect(page.getByText(body, { exact: true })).toBeVisible()

      await removeTestLifecycleRecords(page, cleanup)
      diagnostics.assertClean()
    })

    test('manager creates, publishes, projects, archives, and removes an external citizen service', async ({
      page,
    }) => {
      const diagnostics = installBrowserDiagnostics(page)
      const title = `Браузерна зовнішня послуга · ${testMunicipality.shortName}`
      const url = 'https://browser-services.example.test/start'
      const cleanup = {
        path: '/services',
        title,
        archiveButtonName: 'В архів',
        archiveMessage: /Архівувати/u,
        deleteButtonName: 'Видалити',
        deleteMessage: /Безповоротно видалити/u,
      } satisfies LifecycleCleanup

      await removeTestLifecycleRecords(page, cleanup)
      await openAdminPage(page, '/services/new')
      const titleInput = page.getByLabel('Назва')
      await titleInput.fill(title)
      await dismissConfirmation(
        page,
        () => page.getByRole('link', { name: 'До переліку' }).click(),
        /Є незбережені зміни/u,
      )
      await expect(page).toHaveURL(`${adminOrigin}/services/new`)
      await expect(titleInput).toHaveValue(title)
      await selectComboboxOption(page, 'Тип', 'Зовнішній сервіс')
      await page.getByLabel('Зовнішня адреса').fill(url)
      await page.getByRole('button', { name: 'Зберегти' }).click()

      await expect(page).toHaveURL(/\/services\/[0-9a-f-]+$/u)
      await expect(page.getByText('Чернетка', { exact: true })).toBeVisible()
      await page.getByRole('button', { name: 'Опублікувати' }).click()
      await expect(
        page.getByText('Послугу опубліковано.', { exact: true }),
      ).toBeVisible()

      await openPublicPage(page, '/services')
      await page
        .getByRole('link', { name: 'Соціальна підтримка', exact: true })
        .click()
      await waitForHydration(page)
      await expect(
        page.getByRole('link', {
          name: new RegExp(`^${title}.*новій вкладці`, 'u'),
        }),
      ).toHaveAttribute('href', url)

      await removeTestLifecycleRecords(page, cleanup)
      diagnostics.assertClean()
    })
  })
