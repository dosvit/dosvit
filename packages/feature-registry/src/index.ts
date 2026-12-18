const featureKeyPattern = /^[a-z][a-z0-9-]{0,62}$/u
const canonicalRootPathPattern =
  /^\/[a-z0-9]+(?:[-_][a-z0-9]+)*(?:\/[a-z0-9]+(?:[-_][a-z0-9]+)*)*$/u

export type FeatureRegistryEntry = {
  readonly key: string
}

export type FeatureRegistryOptions<Entry extends FeatureRegistryEntry> = {
  readonly pathFor: (entry: Entry) => string
  readonly reservedPaths?: readonly string[]
  readonly surface: string
}

const pathsOverlap = (left: string, right: string): boolean => {
  if (left === '/' || right === '/') {
    return left === right
  }

  return (
    left === right ||
    left.startsWith(`${right}/`) ||
    right.startsWith(`${left}/`)
  )
}

const assertCanonicalRootPath = (path: string, description: string): void => {
  if (!canonicalRootPathPattern.test(path)) {
    throw new Error(
      `${description} must be a canonical static route root such as /news.`,
    )
  }
}

/**
 * Builds the host's static feature registry and fails the build immediately
 * when two compiled features could own the same route tree.
 */
export const createFeatureRegistry = <Entry extends FeatureRegistryEntry>(
  entries: readonly Entry[],
  options: FeatureRegistryOptions<Entry>,
): ReadonlyMap<string, Entry> => {
  const reservedPaths = options.reservedPaths ?? []
  for (const reservedPath of reservedPaths) {
    if (reservedPath !== '/') {
      assertCanonicalRootPath(
        reservedPath,
        `${options.surface} reserved path ${reservedPath}`,
      )
    }
  }

  const registry = new Map<string, Entry>()
  const claimedPaths: { readonly key: string; readonly path: string }[] = []

  for (const entry of entries) {
    if (!featureKeyPattern.test(entry.key)) {
      throw new Error(
        `${options.surface} feature key ${entry.key} is not canonical.`,
      )
    }
    if (registry.has(entry.key)) {
      throw new Error(
        `${options.surface} feature key ${entry.key} is compiled more than once.`,
      )
    }

    const path = options.pathFor(entry)
    assertCanonicalRootPath(
      path,
      `${options.surface} feature ${entry.key} route ${path}`,
    )

    const reservedConflict = reservedPaths.find((reservedPath) =>
      pathsOverlap(path, reservedPath),
    )
    if (reservedConflict) {
      throw new Error(
        `${options.surface} feature ${entry.key} route ${path} conflicts with reserved route ${reservedConflict}.`,
      )
    }

    const featureConflict = claimedPaths.find((claimed) =>
      pathsOverlap(path, claimed.path),
    )
    if (featureConflict) {
      throw new Error(
        `${options.surface} feature ${entry.key} route ${path} conflicts with ${featureConflict.key} route ${featureConflict.path}.`,
      )
    }

    registry.set(entry.key, entry)
    claimedPaths.push({ key: entry.key, path })
  }

  return registry
}
