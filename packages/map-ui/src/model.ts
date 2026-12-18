export type DosvitMapMarker = {
  readonly key: string
  readonly title: string
  readonly detail: string | null
  readonly latitude: number
  readonly longitude: number
  readonly href: string | null
  readonly linkLabel?: string
}

export const isMappableCoordinate = (
  latitude: number | null,
  longitude: number | null,
): boolean =>
  latitude !== null &&
  longitude !== null &&
  latitude >= -90 &&
  latitude <= 90 &&
  longitude >= -180 &&
  longitude <= 180 &&
  (latitude !== 0 || longitude !== 0)
