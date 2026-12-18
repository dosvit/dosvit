import { readFileSync, readdirSync } from 'node:fs'
import { dirname, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

/*
 * The guard tokens.css has always claimed existed.
 *
 * Component stylesheets may only reach for the semantic layer. A raw colour is
 * not merely untidy: every token is a `light-dark()` pair and every theme
 * remaps the ramp, so a literal is a value that cannot follow the colour
 * scheme or the municipality theme. This suite was written after a sweep found
 * 1100 of them — 298 distinct values, including six different brand reds — in
 * component `<style>` blocks that no test had ever looked at.
 *
 * Templates and scripts are deliberately out of scope: a dictionary colour
 * chosen by an editor is data, and it legitimately arrives as a hexadecimal
 * string.
 */
const workspaceRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const sourceRoots = ['apps', 'features', 'packages'] as const
const ignoredDirectories = new Set([
  '.nuxt',
  '.output',
  '.turbo',
  'dist',
  'node_modules',
])

/*
 * The design system itself is where literals belong: tokens.css defines the
 * ramps every other file consumes, and base.css paints the document from them.
 */
const tokenSources = new Set([
  'packages/design-system/tokens.css',
  'packages/design-system/base.css',
  'packages/design-system/primitives.css',
])

const listVueFiles = (directory: string): readonly string[] =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) {
      return ignoredDirectories.has(entry.name)
        ? []
        : listVueFiles(resolve(directory, entry.name))
    }

    return entry.isFile() && entry.name.endsWith('.vue')
      ? [
          relative(workspaceRoot, resolve(directory, entry.name))
            .split(sep)
            .join('/'),
        ]
      : []
  })

const styleBlocks = (source: string): readonly string[] =>
  [...source.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(
    (match) => match[1] ?? '',
  )

/** `#rrggbb`, `rgb(31 58 67 / 7%)`, `rgba(24, 16, 17, .2)`, `hsl(...)`. */
const literalColour = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(\s*[\d.]/

const findings = sourceRoots
  .flatMap((root) => listVueFiles(resolve(workspaceRoot, root)))
  .filter((file) => !tokenSources.has(file))
  .flatMap((file) => {
    const source = readFileSync(resolve(workspaceRoot, file), 'utf8')
    return styleBlocks(source).flatMap((css) =>
      css
        .split('\n')
        .map((line, index) => ({ file, line: line.trim(), index }))
        .filter((entry) => literalColour.test(entry.line))
        .map((entry) => `${entry.file}: ${entry.line}`),
    )
  })

describe('design tokens', () => {
  it('keeps raw colour literals out of component stylesheets', () => {
    expect(findings).toEqual([])
  })

  it('resolves every --dv- custom property a stylesheet reads', () => {
    const declared = new Set(
      [
        ...readFileSync(
          resolve(workspaceRoot, 'packages/design-system/tokens.css'),
          'utf8',
        ).matchAll(/^\s*(--dv-[a-z0-9-]+)\s*:/gm),
      ].map((match) => match[1]),
    )

    /*
     * Primitives declare component-scoped properties of their own — the rail
     * width a card reads, the marker colour an accordion takes — which are set
     * on the component rather than in tokens.css. They are legitimate, so the
     * check is that a name is defined *somewhere* in the design system.
     */
    for (const match of readFileSync(
      resolve(workspaceRoot, 'packages/design-system/primitives.css'),
      'utf8',
    ).matchAll(/(--dv-[a-z0-9-]+)\s*:/g)) {
      declared.add(match[1])
    }

    const unknown = new Set<string>()
    for (const file of sourceRoots.flatMap((root) =>
      listVueFiles(resolve(workspaceRoot, root)),
    )) {
      const source = readFileSync(resolve(workspaceRoot, file), 'utf8')
      for (const css of styleBlocks(source)) {
        for (const local of css.matchAll(/(--dv-[a-z0-9-]+)\s*:/g)) {
          declared.add(local[1])
        }
      }
    }

    for (const file of sourceRoots.flatMap((root) =>
      listVueFiles(resolve(workspaceRoot, root)),
    )) {
      const source = readFileSync(resolve(workspaceRoot, file), 'utf8')
      for (const css of styleBlocks(source)) {
        for (const read of css.matchAll(/var\(\s*(--dv-[a-z0-9-]+)/g)) {
          if (!declared.has(read[1])) unknown.add(`${file}: ${read[1]}`)
        }
      }
    }

    expect([...unknown]).toEqual([])
  })
})
