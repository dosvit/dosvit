import type {
  ParticipationBudgetPresentation,
  ParticipationBudgetSnapshot,
} from '@dosvit/contracts/participation-budget'

const providerLinks = (providerBaseUrl: string) => {
  const base = new URL(providerBaseUrl)
  return {
    home: base.toString(),
    projects: new URL('/projects', base).toString(),
    submitProject: new URL('/projects/create', base).toString(),
  }
}

const snapshotProjectUrlsMatchProvider = (
  snapshot: ParticipationBudgetSnapshot,
): boolean => {
  const providerOrigin = new URL(snapshot.providerBaseUrl).origin
  return snapshot.projects.every(
    (project) => new URL(project.externalUrl).origin === providerOrigin,
  )
}

export const resolveParticipationBudgetPresentation = (
  providerBaseUrl: string | null,
  retainedSnapshot: ParticipationBudgetSnapshot | null,
): ParticipationBudgetPresentation => {
  if (providerBaseUrl === null) {
    return { status: 'unconfigured', links: null, snapshot: null }
  }

  const links = providerLinks(providerBaseUrl)
  if (retainedSnapshot === null) {
    return {
      status: 'external-link-only',
      links,
      snapshot: null,
      reason: 'no-snapshot',
    }
  }
  if (
    retainedSnapshot.providerBaseUrl !== providerBaseUrl ||
    !snapshotProjectUrlsMatchProvider(retainedSnapshot)
  ) {
    return {
      status: 'external-link-only',
      links,
      snapshot: null,
      reason: 'provider-changed',
    }
  }
  return { status: 'cached-summary', links, snapshot: retainedSnapshot }
}
