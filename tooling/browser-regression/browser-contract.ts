import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, type Response } from '@playwright/test'

import type { BrowserSurface } from './environment'

export type BrowserAccess =
  | 'anonymous'
  | 'member'
  | 'manager'
  | 'admin'
  | 'platform-operator'

const browserAccessTokenEnvironmentNames = {
  member: 'DOSVIT_BROWSER_REGRESSION_MEMBER_TOKEN',
  manager: 'DOSVIT_BROWSER_REGRESSION_MANAGER_TOKEN',
  admin: 'DOSVIT_BROWSER_REGRESSION_ADMIN_TOKEN',
  'platform-operator': 'DOSVIT_BROWSER_REGRESSION_PLATFORM_OPERATOR_TOKEN',
} as const satisfies Record<Exclude<BrowserAccess, 'anonymous'>, string>

const deterministicMapTile = `
<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
  <rect width="256" height="256" fill="#edf0ed"/>
  <path d="M0 64h256M0 128h256M0 192h256M64 0v256M128 0v256M192 0v256"
    stroke="#d6dbd6" stroke-width="1"/>
</svg>`

const deterministicEmbed = `<!doctype html>
<html lang="uk"><head><meta charset="utf-8"><title>Тестове вбудоване медіа</title></head>
<body><p>Повністю вигадане вбудоване медіа для браузерної перевірки DOSVIT.</p></body></html>`

export type BrowserDiagnostics = {
  readonly assertClean: (options?: { readonly soft?: boolean }) => void
}

export const authenticateBrowserPage = async (
  page: Page,
  access: BrowserAccess,
): Promise<void> => {
  if (access === 'anonymous') return

  const tokenName = browserAccessTokenEnvironmentNames[access]
  const token = process.env[tokenName]
  if (!token) {
    throw new Error(`${tokenName} was not supplied by the Playwright config.`)
  }

  await page.setExtraHTTPHeaders({ authorization: `Bearer ${token}` })
}

export const installBrowserDiagnostics = (
  page: Page,
  options: {
    readonly allowedMessages?: readonly RegExp[]
  } = {},
): BrowserDiagnostics => {
  const failures: string[] = []

  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') {
      failures.push(`console.${message.type()}: ${message.text()}`)
    }
  })
  page.on('pageerror', (error) => failures.push(`pageerror: ${error.message}`))
  page.on('request', (request) => {
    if (request.url().includes('/toJSON')) {
      failures.push(`invalid serialization request: ${request.url()}`)
    }
  })

  return {
    assertClean: (assertionOptions = {}) => {
      const unexpectedFailures = failures.filter(
        (failure) =>
          !options.allowedMessages?.some((pattern) => pattern.test(failure)),
      )
      const diagnosticsMessage = unexpectedFailures.join('\n')
      if (assertionOptions.soft) {
        expect.soft(unexpectedFailures, diagnosticsMessage).toEqual([])
        return
      }
      expect(unexpectedFailures, diagnosticsMessage).toEqual([])
    },
  }
}

export const prepareDeterministicPage = async (page: Page): Promise<void> => {
  await Promise.all([
    page.route('https://tile.openstreetmap.org/**', async (route) => {
      await route.fulfill({
        body: deterministicMapTile,
        contentType: 'image/svg+xml',
        status: 200,
      })
    }),
    page.route(
      'https://www.openstreetmap.org/export/embed.html**',
      async (route) => {
        await route.fulfill({
          body: deterministicEmbed,
          contentType: 'text/html; charset=utf-8',
          status: 200,
        })
      },
    ),
    page.route('https://www.youtube.com/embed/**', async (route) => {
      await route.fulfill({
        body: deterministicEmbed,
        contentType: 'text/html; charset=utf-8',
        status: 200,
      })
    }),
    page.route('https://www.youtube-nocookie.com/embed/**', async (route) => {
      await route.fulfill({
        body: deterministicEmbed,
        contentType: 'text/html; charset=utf-8',
        status: 200,
      })
    }),
  ])
}

/**
 * Waits for every asset that can affect the current viewport before a visual
 * assertion. CSS backgrounds are not represented by document.images, so they
 * are resolved and decoded through an in-page Image using the browser cache.
 */
export const waitForVisualAssets = async (page: Page): Promise<void> => {
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    await document.fonts.ready
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    )

    const isVisible = (element: Element): boolean => {
      const style = getComputedStyle(element)
      if (style.display === 'none' || style.visibility === 'hidden') {
        return false
      }
      const rectangle = element.getBoundingClientRect()
      return (
        rectangle.width > 0 &&
        rectangle.height > 0 &&
        rectangle.bottom >= 0 &&
        rectangle.right >= 0 &&
        rectangle.top <= window.innerHeight &&
        rectangle.left <= window.innerWidth
      )
    }

    const safeAssetLabel = (source: string): string => {
      try {
        const url = new URL(source, document.baseURI)
        return `${url.origin}${url.pathname}`
      } catch {
        return 'invalid visual asset URL'
      }
    }

    const waitForImage = async (
      image: HTMLImageElement,
      source: string,
    ): Promise<void> => {
      if (!image.complete) {
        await new Promise<void>((resolve, reject) => {
          const timeout = window.setTimeout(
            () =>
              reject(
                new Error(`Visual asset timed out: ${safeAssetLabel(source)}`),
              ),
            10_000,
          )
          const settle = (result: 'load' | 'error'): void => {
            window.clearTimeout(timeout)
            image.removeEventListener('load', onLoad)
            image.removeEventListener('error', onError)
            if (result === 'load') {
              resolve()
              return
            }
            reject(new Error(`Visual asset failed: ${safeAssetLabel(source)}`))
          }
          const onLoad = (): void => settle('load')
          const onError = (): void => settle('error')
          image.addEventListener('load', onLoad, { once: true })
          image.addEventListener('error', onError, { once: true })
        })
      }
      if (image.naturalWidth === 0) {
        throw new Error(`Visual asset failed: ${safeAssetLabel(source)}`)
      }
      await image.decode().catch(() => undefined)
    }

    const visibleImages = [...document.images].filter(isVisible)
    await Promise.all(
      visibleImages.map((image) =>
        waitForImage(image, image.currentSrc || image.src),
      ),
    )

    const backgroundUrls = new Set<string>()
    const collectBackgroundUrls = (backgroundImage: string): void => {
      for (const match of backgroundImage.matchAll(
        /url\(\s*(?:(["'])(.*?)\1|([^)]*))\s*\)/gu,
      )) {
        const source = (match[2] ?? match[3] ?? '').trim()
        if (source) {
          backgroundUrls.add(new URL(source, document.baseURI).href)
        }
      }
    }

    for (const element of document.querySelectorAll('body *')) {
      if (!isVisible(element)) continue
      collectBackgroundUrls(getComputedStyle(element).backgroundImage)
      collectBackgroundUrls(
        getComputedStyle(element, '::before').backgroundImage,
      )
      collectBackgroundUrls(
        getComputedStyle(element, '::after').backgroundImage,
      )
    }

    await Promise.all(
      [...backgroundUrls].map(async (source) => {
        const image = new Image()
        image.src = source
        await waitForImage(image, source)
      }),
    )

    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    )
  })
}

export const openDosvitPage = async (
  page: Page,
  input: {
    readonly origin: string
    readonly path: string
    readonly surface: BrowserSurface
    readonly expectedStatus?: number
    readonly mainSelector?: string
    readonly shellSelector?: string
  },
): Promise<Response | null> => {
  const response = await page.goto(`${input.origin}${input.path}`, {
    waitUntil: 'domcontentloaded',
  })
  if (input.expectedStatus === undefined) {
    expect(response?.status()).toBeLessThan(500)
  } else {
    expect(response?.status()).toBe(input.expectedStatus)
  }

  const shell = page.locator(
    input.shellSelector ??
      (input.surface === 'public' ? '.site-shell' : '.admin-shell'),
  )
  await expect(shell).toBeVisible()
  await expect(
    page.locator(
      input.mainSelector ??
        (input.surface === 'public' ? '#main-content' : '#admin-main-content'),
    ),
  ).toBeVisible()
  await waitForVisualAssets(page)

  return response
}

export const assertNoGlobalOverflow = async (page: Page): Promise<void> => {
  const dimensions = await page.evaluate(() => ({
    body: document.body.scrollWidth,
    document: document.documentElement.scrollWidth,
    viewport: window.innerWidth,
  }))

  expect(dimensions.body).toBeLessThanOrEqual(dimensions.viewport + 1)
  expect(dimensions.document).toBeLessThanOrEqual(dimensions.viewport + 1)
}

export const scanAccessibility = async (page: Page) => {
  const results = await new AxeBuilder({ page })
    // Nuxt's development error overlay is framework-owned shadow DOM, not part
    // of the shipped application. The suite still scans the rendered error
    // page beneath it and rejects nested controls in every DOSVIT surface.
    .exclude('nuxt-error-overlay')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()

  const zeroToleranceViolations = results.violations
    .filter(
      (violation) =>
        violation.impact === 'critical' || violation.impact === 'serious',
    )
    .map((violation) => ({
      id: violation.id,
      targets: violation.nodes.map((node) => ({
        target: node.target,
        ...(violation.id === 'color-contrast'
          ? {
              evidence: [...node.any, ...node.all, ...node.none]
                .map((check) => check.data)
                .filter((data) => data !== null && data !== undefined),
            }
          : {}),
      })),
    }))

  expect(
    zeroToleranceViolations,
    `Accessibility violations which may not be baselined:\n${JSON.stringify(zeroToleranceViolations, null, 2)}`,
  ).toEqual([])

  return `${JSON.stringify(
    results.violations.map((violation) => ({
      help: violation.help,
      id: violation.id,
      impact: violation.impact,
      targets: violation.nodes.map((node) => node.target),
      ...(violation.id === 'color-contrast'
        ? {
            evidence: violation.nodes.map((node) => ({
              checks: [...node.any, ...node.all, ...node.none]
                .map((check) => check.data)
                .filter((data) => data !== null && data !== undefined),
              target: node.target,
            })),
          }
        : {}),
    })),
    null,
    2,
  )}\n`
}
