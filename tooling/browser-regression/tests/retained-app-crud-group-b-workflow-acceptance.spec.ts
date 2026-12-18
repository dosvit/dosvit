import { expect, type Page, test } from '@playwright/test'

import { testMunicipality } from '../../../packages/database/src/test-municipality'

import {
  authenticateBrowserPage,
  installBrowserDiagnostics,
  openDosvitPage,
  prepareDeterministicPage,
} from '../browser-contract'
import { adminOrigin, publicOrigin } from '../environment'

const openAdminPage = async (page: Page, path: string): Promise<void> => {
  await openDosvitPage(page, {
    origin: adminOrigin,
    path,
    surface: 'admin',
  })
}

const openPublicPage = async (page: Page, path: string): Promise<void> => {
  await openDosvitPage(page, {
    origin: publicOrigin,
    path,
    surface: 'public',
  })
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
        await dialog.dismiss().catch(() => undefined)
        reject(error)
      }
    })
  })

  await action()
  await handled
}

const adminOverviewLink = (page: Page) =>
  page
    .getByRole('navigation', { name: 'Навігація панелі керування' })
    .getByRole('link', { name: 'Огляд', exact: true })

test.describe
  .serial('retained app CRUD acceptance · group B', () => {
    test.setTimeout(90_000)

    test.beforeEach(async ({ page }) => {
      await prepareDeterministicPage(page)
    })

    test('manager updates and restores the budget-simulator provider projection', async ({
      page,
    }) => {
      const diagnostics = installBrowserDiagnostics(page)
      const baselinePath = 'fictional-test-hromada'
      const changedPath = 'browser-e2e-budget-simulator'

      await authenticateBrowserPage(page, 'manager')

      const saveProviderPath = async (value: string): Promise<void> => {
        await openAdminPage(page, '/budget-simulator')
        const providerPath = page.locator('.simulator-admin__form input')
        if ((await providerPath.inputValue()) === value) return
        await providerPath.fill(value)
        await page.getByRole('button', { name: 'Зберегти' }).click()
        await expect(
          page.getByText('Налаштування збережено.', { exact: true }),
        ).toBeVisible()
        await expect(providerPath).toHaveValue(value)
      }

      await saveProviderPath(baselinePath)
      try {
        await openAdminPage(page, '/budget-simulator')
        const providerPath = page.locator('.simulator-admin__form input')
        await providerPath.fill(changedPath)
        await handleConfirmation(
          page,
          () => adminOverviewLink(page).click(),
          'dismiss',
          /Є незбережені зміни/u,
        )
        await expect(page).toHaveURL(`${adminOrigin}/budget-simulator`)
        await expect(providerPath).toHaveValue(changedPath)

        await page.getByRole('button', { name: 'Зберегти' }).click()
        await expect(
          page.getByText('Налаштування збережено.', { exact: true }),
        ).toBeVisible()

        await openPublicPage(page, '/budget-simulator')
        await expect(
          page.getByRole('link', {
            name: 'Відкрити симулятор у новій вкладці',
          }),
        ).toHaveAttribute('href', `https://simulator.cost.ua/${changedPath}/`)
      } finally {
        try {
          await saveProviderPath(baselinePath)
        } finally {
          diagnostics.assertClean({ soft: true })
        }
      }
    })

    test('manager edits and restores the E-data public explanation', async ({
      page,
    }) => {
      const diagnostics = installBrowserDiagnostics(page)
      const baseline = `Вигадана довідка про публічні кошти · ${testMunicipality.name}`
      const changed = `Браузерна довідка про публічні кошти · ${testMunicipality.shortName}`

      await authenticateBrowserPage(page, 'manager')

      const saveAbout = async (value: string): Promise<void> => {
        await openAdminPage(page, '/e-data-spending/about')
        await page
          .getByRole('textbox', { name: 'Редактор форматованого тексту' })
          .fill(value)
        await page.getByRole('button', { name: 'Зберегти' }).click()
        await expect(
          page.getByText('Текст збережено.', { exact: true }),
        ).toBeVisible()
      }

      await saveAbout(baseline)
      try {
        await openAdminPage(page, '/e-data-spending/about')
        const editor = page.getByRole('textbox', {
          name: 'Редактор форматованого тексту',
        })
        await editor.fill(changed)
        await handleConfirmation(
          page,
          () =>
            page
              .getByRole('link', { name: 'Стан і статистика', exact: true })
              .click(),
          'dismiss',
          /Є незбережені зміни/u,
        )
        await expect(page).toHaveURL(`${adminOrigin}/e-data-spending/about`)
        await expect(editor).toHaveText(changed)

        await page.getByRole('button', { name: 'Зберегти' }).click()
        await expect(
          page.getByText('Текст збережено.', { exact: true }),
        ).toBeVisible()

        await openPublicPage(page, '/e-data-spending/about')
        await expect(page.getByText(changed, { exact: true })).toBeVisible()
      } finally {
        try {
          await saveAbout(baseline)
        } finally {
          diagnostics.assertClean({ soft: true })
        }
      }
    })

    test('manager edits and restores a published gender-equality section', async ({
      page,
    }) => {
      const diagnostics = installBrowserDiagnostics(page)
      const sectionTitle = 'Що таке гендерна рівність'
      const baseline = `${sectionTitle}. Повністю вигаданий матеріал для ${testMunicipality.name}.`
      const changed = `Браузерний матеріал про рівні можливості · ${testMunicipality.shortName}`

      await authenticateBrowserPage(page, 'manager')

      const saveFirstSection = async (value: string): Promise<void> => {
        await openAdminPage(page, '/gender-equality')
        await page
          .getByRole('textbox', { name: 'Редактор форматованого тексту' })
          .fill(value)
        await page.getByLabel('Показувати на сайті').check()
        await page.getByRole('button', { name: 'Зберегти матеріал' }).click()
        await expect(
          page.getByText('Матеріал збережено.', { exact: true }),
        ).toBeVisible()
      }

      await saveFirstSection(baseline)
      try {
        await openAdminPage(page, '/gender-equality')
        const editor = page.getByRole('textbox', {
          name: 'Редактор форматованого тексту',
        })
        await editor.fill(changed)
        await handleConfirmation(
          page,
          () =>
            page
              .getByRole('button', { name: /Українське законодавство/u })
              .click(),
          'dismiss',
          /Є незбережені зміни/u,
        )
        await expect(
          page.getByRole('heading', { name: sectionTitle }),
        ).toBeVisible()
        await expect(editor).toHaveText(changed)

        await page.getByRole('button', { name: 'Зберегти матеріал' }).click()
        await expect(
          page.getByText('Матеріал збережено.', { exact: true }),
        ).toBeVisible()

        await openPublicPage(page, '/gender-equality/what-is-gender-equality')
        await expect(page.getByText(changed, { exact: true })).toBeVisible()
      } finally {
        try {
          await saveFirstSection(baseline)
        } finally {
          diagnostics.assertClean({ soft: true })
        }
      }
    })

    test('manager edits and restores a landing-page informer', async ({
      page,
    }) => {
      const diagnostics = installBrowserDiagnostics(page)
      const baseline = 'Вигаданих мешканців'
      const changed = `Браузерних мешканців · ${testMunicipality.shortName}`

      await authenticateBrowserPage(page, 'manager')

      const firstInformer = () =>
        page
          .locator('.landing-admin-card')
          .filter({
            has: page.getByRole('heading', { name: 'Інформери', exact: true }),
          })
          .locator('ol > li')
          .first()

      const saveInformerTitle = async (value: string): Promise<void> => {
        await openAdminPage(page, '/landing')
        const informer = firstInformer()
        const title = informer.getByLabel('Назва')
        if ((await title.inputValue()) === value) return
        await title.fill(value)
        await informer.getByRole('button', { name: 'Зберегти' }).click()
        await page.waitForLoadState('networkidle')
        await expect(title).toHaveValue(value)
      }

      await saveInformerTitle(baseline)
      try {
        await openAdminPage(page, '/landing')
        const informerTitle = firstInformer().getByLabel('Назва')
        await informerTitle.fill(changed)
        await handleConfirmation(
          page,
          () => page.getByRole('button', { name: 'Вигляд' }).click(),
          'dismiss',
          /Є незбережені зміни/u,
        )
        await expect(informerTitle).toHaveValue(changed)
        await expect(
          page.getByRole('button', { name: 'Контент і композиція' }),
        ).toHaveAttribute('aria-current', 'page')

        await firstInformer().getByRole('button', { name: 'Зберегти' }).click()
        await page.waitForLoadState('networkidle')

        await openPublicPage(page, '/landing')
        await expect(
          page.getByRole('heading', { name: changed, exact: true }),
        ).toBeVisible()
      } finally {
        try {
          await saveInformerTitle(baseline)
        } finally {
          diagnostics.assertClean({ soft: true })
        }
      }
    })

    test('manager updates and restores the Open Budget public title', async ({
      page,
    }) => {
      const diagnostics = installBrowserDiagnostics(page)
      const baseline = ''
      const changed = `Браузерний відкритий бюджет · ${testMunicipality.shortName}`

      await authenticateBrowserPage(page, 'manager')

      const saveTitle = async (value: string): Promise<void> => {
        await openAdminPage(page, '/open-budget')
        const title = page.getByLabel('Заголовок сторінки')
        if ((await title.inputValue()) === value) return
        await title.fill(value)
        await page.getByRole('button', { name: 'Зберегти' }).click()
        await expect(
          page.getByText('Налаштування збережено.', { exact: true }),
        ).toBeVisible()
        await expect(title).toHaveValue(value)
      }

      await saveTitle(baseline)
      try {
        await openAdminPage(page, '/open-budget')
        const title = page.getByLabel('Заголовок сторінки')
        await title.fill(changed)
        await handleConfirmation(
          page,
          () => adminOverviewLink(page).click(),
          'dismiss',
          /Є незбережені зміни/u,
        )
        await expect(page).toHaveURL(`${adminOrigin}/open-budget`)
        await expect(title).toHaveValue(changed)

        await page.getByRole('button', { name: 'Зберегти' }).click()
        await expect(
          page.getByText('Налаштування збережено.', { exact: true }),
        ).toBeVisible()

        await openPublicPage(page, '/open-budget')
        await expect(
          page.getByRole('heading', { name: changed, exact: true }),
        ).toBeVisible()
      } finally {
        try {
          await saveTitle(baseline)
        } finally {
          diagnostics.assertClean({ soft: true })
        }
      }
    })

    test('manager changes and restores the participation-budget provider boundary', async ({
      page,
    }) => {
      const diagnostics = installBrowserDiagnostics(page)
      const baseline = 'https://participation.example.test/'
      const changed = 'https://browser-participation.example.test/'

      await authenticateBrowserPage(page, 'manager')

      const saveProvider = async (value: string): Promise<void> => {
        await openAdminPage(page, '/participation-budget')
        const provider = page.getByLabel('HTTPS-адреса')
        if ((await provider.inputValue()) === value) return
        await provider.fill(value)
        await page.getByRole('button', { name: 'Зберегти' }).click()
        await expect(
          page.getByText('Налаштування збережено.', { exact: true }),
        ).toBeVisible()
        await expect(provider).toHaveValue(value)
      }

      await saveProvider(baseline)
      try {
        await openAdminPage(page, '/participation-budget')
        const provider = page.getByLabel('HTTPS-адреса')
        await provider.fill(changed)
        await handleConfirmation(
          page,
          () => adminOverviewLink(page).click(),
          'dismiss',
          /Є незбережені зміни/u,
        )
        await expect(page).toHaveURL(`${adminOrigin}/participation-budget`)
        await expect(provider).toHaveValue(changed)

        await page.getByRole('button', { name: 'Зберегти' }).click()
        await expect(
          page.getByText('Налаштування збережено.', { exact: true }),
        ).toBeVisible()
        await expect(
          page.getByText('Лише зовнішнє посилання', { exact: true }),
        ).toBeVisible()

        await openPublicPage(page, '/participation-budget')
        await expect(
          page.getByRole('link', { name: 'Відкрити платформу' }),
        ).toHaveAttribute('href', changed)
      } finally {
        try {
          await saveProvider(baseline)
        } finally {
          diagnostics.assertClean({ soft: true })
        }
      }
    })

    test('manager verifies the Prozorro settings guard and filtered public projection', async ({
      page,
    }) => {
      const diagnostics = installBrowserDiagnostics(page)
      const baselineTagId = '61000000-0000-4000-8000-000000000041'
      const tenderTitle = `Тестова закупівля освітлення · ${testMunicipality.name}`

      await authenticateBrowserPage(page, 'manager')
      await openAdminPage(page, '/prozorro-tenders/settings')
      const tag = page.getByLabel('Тег пов’язаних документів')
      await expect(tag).toHaveValue(baselineTagId)

      // The fixture deliberately retains a legacy tag that is no longer in
      // the live reference list. Exercise the edit boundary without saving a
      // replacement, because a normal editor cannot reselect that retained
      // value after persistence removes it from the rendered options.
      await tag.selectOption({ label: 'Тестова публікація' })

      await handleConfirmation(
        page,
        () =>
          page.getByRole('link', { name: 'Стан імпорту', exact: true }).click(),
        'dismiss',
        /Є незбережені зміни/u,
      )
      await expect(page).toHaveURL(`${adminOrigin}/prozorro-tenders/settings`)
      await expect(tag).toHaveValue('61000000-0000-4000-8000-000000000031')

      await handleConfirmation(
        page,
        () =>
          page.getByRole('link', { name: 'Стан імпорту', exact: true }).click(),
        'accept',
        /Є незбережені зміни/u,
      )
      await expect(page).toHaveURL(`${adminOrigin}/prozorro-tenders`)
      await openAdminPage(page, '/prozorro-tenders/settings')
      await expect(page.getByLabel('Тег пов’язаних документів')).toHaveValue(
        baselineTagId,
      )

      await openPublicPage(page, '/prozorro-tenders')
      await page
        .getByLabel('Пошук за назвою, номером або ЄДРПОУ')
        .fill('освітлення')
      await page.getByRole('button', { name: 'Застосувати' }).click()
      await expect(
        page.getByRole('heading', { name: tenderTitle, exact: true }),
      ).toBeVisible()
      await expect(
        page
          .getByRole('region', { name: 'Перелік закупівель' })
          .locator('article'),
      ).toHaveCount(1)
      diagnostics.assertClean()
    })

    test('manager edits and restores municipality contacts with public projection', async ({
      page,
    }) => {
      const diagnostics = installBrowserDiagnostics(page)
      const baseline = 'Вигаданої тестової громади'
      const changed = `Браузерної громади · ${testMunicipality.shortName}`

      await authenticateBrowserPage(page, 'manager')

      const saveContactsTitle = async (value: string): Promise<void> => {
        await openAdminPage(page, '/municipality-profile')
        const title = page.getByLabel('Заголовок контактів')
        if ((await title.inputValue()) === value) return
        await title.fill(value)
        await page
          .getByRole('button', { name: 'Зберегти й опублікувати' })
          .click()
        await expect(
          page.getByText('Контакти громади збережено й опубліковано.', {
            exact: true,
          }),
        ).toBeVisible()
        await expect(title).toHaveValue(value)
      }

      await saveContactsTitle(baseline)
      try {
        await openAdminPage(page, '/municipality-profile')
        const title = page.getByLabel('Заголовок контактів')
        await title.fill(changed)
        await handleConfirmation(
          page,
          () =>
            page
              .getByRole('link', { name: 'Зворотний зв’язок', exact: true })
              .click(),
          'dismiss',
          /Є незбережені зміни/u,
        )
        await expect(page).toHaveURL(`${adminOrigin}/municipality-profile`)
        await expect(title).toHaveValue(changed)

        await page
          .getByRole('button', { name: 'Зберегти й опублікувати' })
          .click()
        await expect(
          page.getByText('Контакти громади збережено й опубліковано.', {
            exact: true,
          }),
        ).toBeVisible()

        await openPublicPage(page, '/about')
        await expect(page.locator('.dv-page-header__title')).toContainText(
          changed,
        )
      } finally {
        try {
          await saveContactsTitle(baseline)
        } finally {
          diagnostics.assertClean({ soft: true })
        }
      }
    })

    test('municipality member updates and restores their own local profile', async ({
      page,
    }) => {
      const diagnostics = installBrowserDiagnostics(page)
      const baseline = ''
      const changed = 'Учасник вигаданого браузерного сценарію'

      await authenticateBrowserPage(page, 'member')

      const saveSocialStatus = async (value: string): Promise<void> => {
        await openPublicPage(page, '/profile')
        const socialStatus = page.getByLabel('Соціальний статус, необов’язково')
        if ((await socialStatus.inputValue()) === value) return
        await socialStatus.fill(value)
        await page.getByRole('button', { name: 'Зберегти профіль' }).click()
        await expect(
          page.getByText('Профіль збережено.', { exact: true }),
        ).toBeVisible()
        await expect(socialStatus).toHaveValue(value)
      }

      await saveSocialStatus(baseline)
      try {
        await saveSocialStatus(changed)
        await openPublicPage(page, '/profile')
        await expect(
          page.getByLabel('Соціальний статус, необов’язково'),
        ).toHaveValue(changed)
      } finally {
        try {
          await saveSocialStatus(baseline)
        } finally {
          diagnostics.assertClean({ soft: true })
        }
      }
    })
  })
