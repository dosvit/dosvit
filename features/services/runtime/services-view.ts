import type {
  PublicCitizenServiceSummary,
  ServiceCatalogRoot,
  ServicesLifecycleState,
} from '@dosvit/contracts/services'

export const servicesStatePresentation = {
  draft: { label: 'Чернетка', color: 'warning' },
  published: { label: 'Опубліковано', color: 'success' },
  archived: { label: 'Архів', color: 'neutral' },
} as const satisfies Readonly<
  Record<
    ServicesLifecycleState,
    {
      readonly label: string
      readonly color: 'warning' | 'success' | 'neutral'
    }
  >
>

export type ServicesCatalogPreview = {
  readonly children: ServiceCatalogRoot['children']
  readonly remainingChildren: number
}

export function createServicesCatalogPreview(
  root: ServiceCatalogRoot,
  limit = 3,
): ServicesCatalogPreview {
  const boundedLimit = Math.max(0, Math.trunc(limit))
  return {
    children: root.children.slice(0, boundedLimit),
    remainingChildren: Math.max(0, root.children.length - boundedLimit),
  }
}

export type CitizenServiceLink = {
  readonly href: string
  readonly external: boolean
}

export function citizenServiceLink(
  item: PublicCitizenServiceSummary,
): CitizenServiceLink {
  return item.kind === 'external'
    ? { href: item.externalUrl, external: true }
    : { href: item.publicPath, external: false }
}

export function formatServicesDate(
  value: string,
  options: Intl.DateTimeFormatOptions = { dateStyle: 'medium' },
): string {
  return new Intl.DateTimeFormat('uk-UA', {
    timeZone: 'Europe/Kyiv',
    ...options,
  }).format(new Date(value))
}

export function formatServicesFileSize(bytes: number): string {
  if (bytes < 1_024) {
    return `${bytes} Б`
  }
  if (bytes < 1_024 * 1_024) {
    return `${Math.round(bytes / 1_024)} КБ`
  }
  return `${(bytes / (1_024 * 1_024)).toLocaleString('uk-UA', {
    maximumFractionDigits: 1,
  })} МБ`
}
