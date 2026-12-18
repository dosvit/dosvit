import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { loadEnvFile } from 'node:process'
import { defineConfig, devices } from '@playwright/test'

import {
  adminOrigin,
  apiOrigin,
  publicOrigin,
} from './tooling/browser-regression/environment'
import { browserRegressionPresentationAliases } from './tooling/browser-regression/theme-fixtures'

if (existsSync('.env')) {
  loadEnvFile('.env')
}
// The checked-in local defaults fill variables omitted from a developer's
// partial .env; Node deliberately leaves already loaded values unchanged.
loadEnvFile('.env.example')

const inheritedEnvironment = Object.fromEntries(
  Object.entries(process.env).filter(
    (entry): entry is [string, string] => typeof entry[1] === 'string',
  ),
)
const publicPort = new URL(publicOrigin).port
const adminPort = new URL(adminOrigin).port
const browserRegressionManagerToken =
  inheritedEnvironment.DOSVIT_BROWSER_REGRESSION_MANAGER_TOKEN ??
  randomBytes(32).toString('base64url')
const browserRegressionMemberToken =
  inheritedEnvironment.DOSVIT_BROWSER_REGRESSION_MEMBER_TOKEN ??
  randomBytes(32).toString('base64url')
const browserRegressionAdminToken =
  inheritedEnvironment.DOSVIT_BROWSER_REGRESSION_ADMIN_TOKEN ??
  randomBytes(32).toString('base64url')
const browserRegressionPlatformOperatorToken =
  inheritedEnvironment.DOSVIT_BROWSER_REGRESSION_PLATFORM_OPERATOR_TOKEN ??
  randomBytes(32).toString('base64url')
const browserRegressionNow = '2026-08-31T09:00:00.000Z'
const serializedBrowserRegressionPresentationAliases = JSON.stringify(
  browserRegressionPresentationAliases,
)
const allFeatureRoutesSpec = /all-feature-routes\.spec\.ts/u
const workflowAcceptanceSpec = /workflow-acceptance\.spec\.ts/u
process.env.DOSVIT_BROWSER_REGRESSION_MANAGER_TOKEN =
  browserRegressionManagerToken
process.env.DOSVIT_BROWSER_REGRESSION_MEMBER_TOKEN =
  browserRegressionMemberToken
process.env.DOSVIT_BROWSER_REGRESSION_ADMIN_TOKEN = browserRegressionAdminToken
process.env.DOSVIT_BROWSER_REGRESSION_PLATFORM_OPERATOR_TOKEN =
  browserRegressionPlatformOperatorToken

export default defineConfig({
  testDir: './tooling/browser-regression/tests',
  outputDir: 'test-results/browser-regression',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : 4,
  reporter: process.env.CI
    ? [['line'], ['html', { open: 'never' }]]
    : [['list'], ['html', { open: 'never' }]],
  expect: {
    timeout: 10_000,
    toHaveScreenshot: {
      animations: 'disabled',
      caret: 'hide',
      maxDiffPixelRatio: 0.001,
      scale: 'css',
      stylePath: './tooling/browser-regression/screenshot.css',
      threshold: 0.15,
    },
  },
  snapshotPathTemplate:
    '{testDir}/snapshots/{testFilePath}/{projectName}/{arg}{ext}',
  use: {
    colorScheme: 'light',
    contextOptions: {
      reducedMotion: 'reduce',
    },
    locale: 'uk-UA',
    serviceWorkers: 'block',
    timezoneId: 'Europe/Kyiv',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'desktop-chromium',
      testIgnore: [allFeatureRoutesSpec, workflowAcceptanceSpec],
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: 'mobile-chromium',
      testIgnore: [allFeatureRoutesSpec, workflowAcceptanceSpec],
      use: {
        ...devices['iPhone 13'],
        browserName: 'chromium',
        viewport: { width: 390, height: 844 },
      },
    },
    {
      name: 'all-routes-chromium',
      dependencies: ['desktop-chromium', 'mobile-chromium'],
      testMatch: allFeatureRoutesSpec,
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: 'workflow-chromium',
      dependencies: ['all-routes-chromium'],
      testMatch: workflowAcceptanceSpec,
      // Workflow specs exercise durable mutations in the same seeded
      // municipality database. Keep files serialized as well as each
      // describe block so one lifecycle cannot invalidate another's fixture.
      workers: 1,
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
      },
    },
  ],
  webServer: [
    {
      name: 'api',
      command: 'bun --env-file=.env apps/api/src/main.ts',
      env: {
        ...inheritedEnvironment,
        DOSVIT_API_HOST: '127.0.0.1',
        DOSVIT_API_PORT: String(new URL(apiOrigin).port),
        DOSVIT_BROWSER_REGRESSION: 'true',
        DOSVIT_BROWSER_REGRESSION_MANAGER_TOKEN: browserRegressionManagerToken,
        DOSVIT_BROWSER_REGRESSION_MEMBER_TOKEN: browserRegressionMemberToken,
        DOSVIT_BROWSER_REGRESSION_ADMIN_TOKEN: browserRegressionAdminToken,
        DOSVIT_BROWSER_REGRESSION_PLATFORM_OPERATOR_TOKEN:
          browserRegressionPlatformOperatorToken,
        DOSVIT_BROWSER_REGRESSION_NOW: browserRegressionNow,
        DOSVIT_BROWSER_REGRESSION_PRESENTATION_ALIASES:
          serializedBrowserRegressionPresentationAliases,
      },
      url: `${apiOrigin}/health/ready`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      name: 'public-web',
      command: `bun --env-file=../../.env node_modules/.bin/nuxt dev --host 127.0.0.1 --port ${publicPort}`,
      cwd: 'apps/public-web',
      env: {
        ...inheritedEnvironment,
        DOSVIT_BROWSER_REGRESSION: 'true',
        DOSVIT_BROWSER_REGRESSION_MANAGER_TOKEN: browserRegressionManagerToken,
        DOSVIT_BROWSER_REGRESSION_MEMBER_TOKEN: browserRegressionMemberToken,
        DOSVIT_BROWSER_REGRESSION_ADMIN_TOKEN: browserRegressionAdminToken,
        DOSVIT_BROWSER_REGRESSION_PLATFORM_OPERATOR_TOKEN:
          browserRegressionPlatformOperatorToken,
        DOSVIT_PUBLIC_AUTH_ENABLED: 'false',
        NUXT_IGNORE_LOCK: '1',
        NUXT_PUBLIC_DOSVIT_API_BASE_URL: apiOrigin,
        NUXT_PUBLIC_DOSVIT_MUNICIPALITY_HOST: '',
      },
      url: `http://127.0.0.1:${publicPort}/`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      name: 'admin-web',
      command: `bun --env-file=../../.env node_modules/.bin/nuxt dev --host 127.0.0.1 --port ${adminPort}`,
      cwd: 'apps/admin-web',
      env: {
        ...inheritedEnvironment,
        DOSVIT_BROWSER_REGRESSION: 'true',
        DOSVIT_BROWSER_REGRESSION_MANAGER_TOKEN: browserRegressionManagerToken,
        DOSVIT_BROWSER_REGRESSION_MEMBER_TOKEN: browserRegressionMemberToken,
        DOSVIT_BROWSER_REGRESSION_ADMIN_TOKEN: browserRegressionAdminToken,
        DOSVIT_BROWSER_REGRESSION_PLATFORM_OPERATOR_TOKEN:
          browserRegressionPlatformOperatorToken,
        DOSVIT_ADMIN_AUTH_ENABLED: 'false',
        NUXT_IGNORE_LOCK: '1',
        NUXT_PUBLIC_DOSVIT_API_BASE_URL: apiOrigin,
        NUXT_PUBLIC_DOSVIT_MUNICIPALITY_HOST: '',
      },
      url: `http://127.0.0.1:${adminPort}/`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
})
