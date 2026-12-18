import { Buffer } from 'node:buffer'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { testMunicipality } from '../../packages/database/src/test-municipality'
import { testMunicipalityObrii } from '../../packages/database/src/test-municipality-fleet'
import {
  municipalityTenantOrigin,
  municipalityThemeOrigins,
} from './environment'
import {
  browserRegressionPresentationAliases,
  municipalityThemeFixtures,
  municipalityThemes,
} from './theme-fixtures'

const workspaceRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const snapshotRoot = resolve(
  workspaceRoot,
  'tooling/browser-regression/tests/snapshots',
)
const themeSnapshotDirectory = 'theme-visuals.spec.ts'
const viewportProjects = ['desktop-chromium', 'mobile-chromium'] as const
const surfaces = ['public', 'admin'] as const

const collectFiles = (directory: string): readonly string[] =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = resolve(directory, entry.name)
    return entry.isDirectory() ? collectFiles(path) : [path]
  })

const expectedThemeBaselineFiles = viewportProjects
  .flatMap((project) =>
    surfaces.flatMap((surface) =>
      municipalityThemes.flatMap((theme) => [
        `${themeSnapshotDirectory}/${project}/${surface}-${theme}-shell-axe.json`,
        `${themeSnapshotDirectory}/${project}/${surface}-${theme}-shell.png`,
      ]),
    ),
  )
  .sort()

const managedThemeBaselineFiles = collectFiles(
  resolve(snapshotRoot, themeSnapshotDirectory),
)
  .map((path) => relative(snapshotRoot, path))
  .sort()

describe('municipality theme visual baselines', () => {
  it('uses one browser-only alias per complete design theme', () => {
    expect(municipalityThemes).toEqual([
      'sirius',
      'vega',
      'rigel',
      'altair',
      'aldebaran',
      'arcturus',
      'capella',
      'antares',
    ])
    expect(Object.keys(municipalityThemeOrigins)).toEqual(municipalityThemes)
    expect(browserRegressionPresentationAliases).toEqual(
      municipalityThemes.map((theme) => municipalityThemeFixtures[theme]),
    )
    expect(
      new Set(
        browserRegressionPresentationAliases.map(({ hostname }) => hostname),
      ).size,
    ).toBe(municipalityThemes.length)
    expect(
      new Set(
        browserRegressionPresentationAliases.map(
          ({ sourceHostname }) => sourceHostname,
        ),
      ),
    ).toEqual(new Set([testMunicipality.hostname]))
  })

  it('keeps presentation aliases distinct from real tenant origins', () => {
    const altairAlias = municipalityThemeOrigins.altair.public
    const obriiTenant = municipalityTenantOrigin(
      testMunicipalityObrii.hostname,
      'public',
    )

    expect(new URL(altairAlias).hostname).toBe(
      municipalityThemeFixtures.altair.hostname,
    )
    expect(new URL(obriiTenant).hostname).toBe(testMunicipalityObrii.hostname)
    expect(altairAlias).not.toBe(obriiTenant)
  })

  /*
   * Themes are declared once in @dosvit/design-system and reach both shells
   * through its entry point, so the assertion is that the shared file carries
   * every theme and that each host actually imports it.
   */
  it('keeps every browser theme implemented for both application shells', () => {
    const sharedTokens = readFileSync(
      resolve(workspaceRoot, 'packages/design-system/tokens.css'),
      'utf8',
    )
    const hostStyles = [
      'apps/public-web/app/assets/css/main.css',
      'apps/admin-web/app/assets/css/main.css',
    ].map((path) => readFileSync(resolve(workspaceRoot, path), 'utf8'))

    const themeSelectors = (styles: string): readonly string[] =>
      [...styles.matchAll(/\[data-dosvit-theme="([^"]+)"\]/gu)]
        .map((match) => match[1])
        .filter((theme): theme is string => theme !== undefined)
        .filter((theme, index, themes) => themes.indexOf(theme) === index)
        .sort()

    expect(themeSelectors(sharedTokens)).toEqual([...municipalityThemes].sort())

    for (const styles of hostStyles) {
      expect(styles).toContain('@dosvit/design-system/index.css')
    }
  })

  it('exactly matches all themes and viewports to PNG and axe artifacts', () => {
    expect(expectedThemeBaselineFiles).toHaveLength(64)
    expect(managedThemeBaselineFiles).toEqual(expectedThemeBaselineFiles)
  })

  it('keeps every managed theme artifact parseable', () => {
    const pngSignature = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ])

    for (const path of expectedThemeBaselineFiles) {
      const absolutePath = resolve(snapshotRoot, path)
      if (path.endsWith('.png')) {
        expect(readFileSync(absolutePath).subarray(0, 8)).toEqual(pngSignature)
        continue
      }

      expect(JSON.parse(readFileSync(absolutePath, 'utf8'))).toBeInstanceOf(
        Array,
      )
    }
  })
})
