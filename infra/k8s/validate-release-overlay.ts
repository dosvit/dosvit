import { realpathSync, statSync } from 'node:fs'
import { resolve } from 'node:path'

import { validateRenderedReleaseOverlay } from './release-overlay-validation'

const usage =
  'Usage: bun run deployment:validate:release -- <kustomize-overlay-directory>'

const renderOverlay = (overlayDirectory: string): string => {
  const result = Bun.spawnSync({
    cmd: ['kubectl', 'kustomize', overlayDirectory],
    stdout: 'pipe',
    stderr: 'pipe',
  })
  const stdout = new TextDecoder().decode(result.stdout)
  const stderr = new TextDecoder().decode(result.stderr).trim()
  if (result.exitCode !== 0) {
    throw new Error(`Kustomize render failed: ${stderr || 'unknown error'}`)
  }
  return stdout
}

export const validateReleaseOverlayDirectory = (
  overlayPath: string,
): string[] => {
  const resolvedPath = realpathSync(resolve(overlayPath))
  if (!statSync(resolvedPath).isDirectory()) {
    throw new Error(`Release overlay path is not a directory: ${resolvedPath}`)
  }
  return validateRenderedReleaseOverlay(renderOverlay(resolvedPath))
}

const main = (): void => {
  const arguments_ = process.argv.slice(2)
  if (arguments_.includes('--help')) {
    console.info(usage)
    return
  }
  if (arguments_.length !== 1 || !arguments_[0]) {
    console.error(usage)
    process.exitCode = 2
    return
  }

  try {
    const overlayPath = arguments_[0]
    const errors = validateReleaseOverlayDirectory(overlayPath)
    if (errors.length > 0) {
      for (const error of errors) console.error(`- ${error}`)
      process.exitCode = 1
      return
    }
    console.info(
      `Release overlay ${realpathSync(resolve(overlayPath))} is structurally valid.`,
    )
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error)
    console.error(`Release overlay validation failed: ${message}`)
    process.exitCode = 1
  }
}

if (import.meta.main) main()
