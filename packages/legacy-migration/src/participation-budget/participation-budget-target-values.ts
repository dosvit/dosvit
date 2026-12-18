import {
  participationBudgetProjectSchema,
  participationBudgetProviderBaseUrlSchema,
  participationBudgetSnapshotSchema,
  participationBudgetStageKeySchema,
} from '@dosvit/contracts/participation-budget'

import type {
  ParticipationBudgetCurrentProject,
  ParticipationBudgetCurrentSnapshot,
  ParticipationBudgetIssue,
} from './participation-budget-model'
import type { ParticipationBudgetSourceProviderSnapshot } from './participation-budget-source-schema'

// These tokens and fallbacks are copied from the beta.3 SDK's PBProject.
const legacyCategoryColors = {
  'blaze-orange': '#FB7000',
  'purple-heart': '#5E35B1',
  cerise: '#E63A82',
  'boston-blue': '#3B81C1',
  'key-lime-pie': '#BAC928',
  viking: '#63C3DC',
  orange: '#FFA800',
  'bay-of-many': '#29488D',
  tapestry: '#9C4A96',
  'persian-green': '#009688',
  'honey-flower': '#4B1A7E',
  'vida-loca': '#64A420',
  scarlet: '#E61B00',
  mongoose: '#B3AC7A',
  'oslo-gray': '#808991',
} as const

const issue = (
  code: ParticipationBudgetIssue['code'],
  entityType: string,
  legacyId: string,
  path: string,
  message: string,
): ParticipationBudgetIssue => ({
  severity: 'blocker',
  code,
  entityType,
  legacyId,
  path,
  message,
})

export const mapLegacyProviderOrigin = (
  raw: string,
): { readonly value: string | null; readonly canonicalized: boolean } => {
  if (raw !== raw.trim()) return { value: null, canonicalized: false }
  try {
    const parsed = new URL(raw)
    const hasRootShape =
      parsed.pathname === '/' &&
      parsed.search === '' &&
      parsed.hash === '' &&
      parsed.username === '' &&
      parsed.password === ''
    const candidate = `${parsed.origin}/`
    const value = participationBudgetProviderBaseUrlSchema.safeParse(candidate)
    if (!hasRootShape || !value.success) {
      return { value: null, canonicalized: false }
    }
    return { value: value.data, canonicalized: value.data !== raw }
  } catch {
    return { value: null, canonicalized: false }
  }
}

const decimalFromInt = (value: number): string => `${value}.00`

const normalizedProjectUrl = (
  raw: string,
  providerBaseUrl: string,
): string | null => {
  if (raw !== raw.trim()) return null
  try {
    const url = new URL(raw)
    const provider = new URL(providerBaseUrl)
    if (
      url.origin !== provider.origin ||
      url.username !== '' ||
      url.password !== ''
    ) {
      return null
    }
    return url.toString()
  } catch {
    return null
  }
}

const mapProject = (
  snapshot: ParticipationBudgetSourceProviderSnapshot,
  providerBaseUrl: string,
  index: number,
  projectId: string,
): {
  readonly value: ParticipationBudgetCurrentProject | null
  readonly issues: readonly ParticipationBudgetIssue[]
} => {
  const source = snapshot.projection.projects[index]
  if (!source) {
    return { value: null, issues: [] }
  }
  const issues: ParticipationBudgetIssue[] = []
  const identity = `${snapshot.id}:${index}:${source.code}`
  const externalUrl = normalizedProjectUrl(source.link, providerBaseUrl)
  const exactStrings =
    source.code === source.code.trim() &&
    source.name === source.name.trim() &&
    source.author === source.author.trim()
  if (
    source.createdAt === null ||
    source.budget === null ||
    externalUrl === null ||
    !exactStrings
  ) {
    issues.push(
      issue(
        'current-project-cannot-map',
        'ProviderProject',
        identity,
        `records.providerSnapshots[${snapshot.id}].projection.projects[${index}]`,
        'Selected provider project cannot satisfy the safe current-snapshot contract without dropping or inventing data',
      ),
    )
    return { value: null, issues }
  }
  const categoryName = source.category?.name
  const validCategoryName =
    categoryName !== null &&
    categoryName !== undefined &&
    categoryName === categoryName.trim() &&
    categoryName.length > 0
      ? categoryName
      : null
  const rawColor = source.category?.color
  const categoryColor = validCategoryName
    ? (legacyCategoryColors[rawColor as keyof typeof legacyCategoryColors] ??
      '#AAAAAA')
    : null
  const knownStatus = [
    'participant',
    'deleted',
    'rejected',
    'implementation',
  ].includes(source.status)
    ? (source.status as ParticipationBudgetCurrentProject['status'])
    : 'unknown'
  const candidate: ParticipationBudgetCurrentProject = {
    id: projectId,
    code: source.code,
    name: source.name,
    createdAt: new Date(source.createdAt).toISOString(),
    categoryName: validCategoryName,
    categoryColor,
    status: knownStatus,
    authorDisplayName: source.author,
    budget: decimalFromInt(source.budget),
    externalUrl,
    sortOrder: index,
  }
  const contractValue = participationBudgetProjectSchema.safeParse({
    id: candidate.id,
    code: candidate.code,
    name: candidate.name,
    createdAt: candidate.createdAt,
    category:
      candidate.categoryName && candidate.categoryColor
        ? { name: candidate.categoryName, color: candidate.categoryColor }
        : null,
    status: candidate.status,
    authorDisplayName: candidate.authorDisplayName,
    budget: candidate.budget,
    externalUrl: candidate.externalUrl,
  })
  if (!contractValue.success) {
    issues.push(
      issue(
        'current-project-cannot-map',
        'ProviderProject',
        identity,
        `records.providerSnapshots[${snapshot.id}].projection.projects[${index}]`,
        'Selected provider project exceeds the reviewed current-snapshot contract',
      ),
    )
    return { value: null, issues }
  }
  return { value: candidate, issues }
}

export const materializeParticipationBudgetSnapshot = (
  snapshot: ParticipationBudgetSourceProviderSnapshot,
  projectIds: readonly string[],
): {
  readonly value: ParticipationBudgetCurrentSnapshot | null
  readonly issues: readonly ParticipationBudgetIssue[]
  readonly canonicalizedOrigin: boolean
} => {
  const issues: ParticipationBudgetIssue[] = []
  const origin = mapLegacyProviderOrigin(snapshot.providerBaseUrl)
  if (!origin.value) {
    return {
      value: null,
      canonicalizedOrigin: false,
      issues: [
        issue(
          'current-snapshot-origin-invalid',
          'ProviderSnapshot',
          snapshot.id,
          'providerBaseUrl',
          'Selected provider snapshot does not use a safe public HTTPS root origin',
        ),
      ],
    }
  }
  const stages: ParticipationBudgetCurrentSnapshot['stages'][number][] = []
  snapshot.projection.stages.forEach((stage, index) => {
    const key = participationBudgetStageKeySchema.safeParse(stage.name)
    if (!key.success) {
      issues.push(
        issue(
          'current-stage-cannot-map',
          'ProviderStage',
          `${snapshot.id}:${index}:${stage.name}`,
          `projection.stages[${index}].name`,
          'Selected provider stage is outside the five beta.3 UI stage keys',
        ),
      )
      return
    }
    stages.push({
      key: key.data,
      endsAt: new Date(stage.ends).toISOString(),
      sortOrder: index,
    })
  })
  const projects: ParticipationBudgetCurrentProject[] = []
  snapshot.projection.projects.forEach((_, index) => {
    const mapped = mapProject(
      snapshot,
      origin.value as string,
      index,
      projectIds[index] ?? '',
    )
    issues.push(...mapped.issues)
    if (mapped.value) projects.push(mapped.value)
  })
  if (issues.some(({ severity }) => severity === 'blocker')) {
    return {
      value: null,
      issues,
      canonicalizedOrigin: origin.canonicalized,
    }
  }
  const candidate: ParticipationBudgetCurrentSnapshot = {
    providerBaseUrl: origin.value,
    sessionStartsAt: new Date(snapshot.projection.start).toISOString(),
    projectsCount: snapshot.projection.projectsCount,
    budget: decimalFromInt(snapshot.projection.budget),
    capturedAt: new Date(snapshot.capturedAt).toISOString(),
    stages,
    projects,
  }
  const contractValue = participationBudgetSnapshotSchema.safeParse({
    ...candidate,
    stages: candidate.stages.map(({ key, endsAt }) => ({ key, endsAt })),
    projects: candidate.projects.map((project) => ({
      id: project.id,
      code: project.code,
      name: project.name,
      createdAt: project.createdAt,
      category:
        project.categoryName && project.categoryColor
          ? { name: project.categoryName, color: project.categoryColor }
          : null,
      status: project.status,
      authorDisplayName: project.authorDisplayName,
      budget: project.budget,
      externalUrl: project.externalUrl,
    })),
  })
  if (!contractValue.success) {
    return {
      value: null,
      canonicalizedOrigin: origin.canonicalized,
      issues: [
        issue(
          'current-project-cannot-map',
          'ProviderSnapshot',
          snapshot.id,
          'projection',
          'Selected provider snapshot cannot satisfy the complete current-snapshot contract',
        ),
      ],
    }
  }
  return {
    value: candidate,
    issues,
    canonicalizedOrigin: origin.canonicalized,
  }
}
