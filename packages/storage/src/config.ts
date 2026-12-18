import { StorageError } from './storage-error'

export const DEFAULT_MAX_UPLOAD_BYTES = 10 * 1024 * 1024

export type ObjectStorageConfig = {
  readonly accessKeyId: string
  readonly bucket: string
  readonly endpoint: string
  readonly maxUploadBytes: number
  /**
   * Origin the signed download URLs point at. Equal to `endpoint` unless the
   * store answers to a different name inside the deployment than it does from
   * a browser.
   */
  readonly publicEndpoint: string
  readonly region: string
  readonly secretAccessKey: string
}

export type ImagorConfig =
  | {
      readonly baseUrl: string
      readonly mode: 'signed'
      readonly secret: string
    }
  | {
      readonly baseUrl: string
      readonly mode: 'unsafe-local'
    }

type Environment = Readonly<Record<string, string | undefined>>

function requireValue(environment: Environment, name: string): string {
  const value = environment[name]?.trim()
  if (!value) {
    throw new StorageError('CONFIGURATION_INVALID', `${name} is required.`)
  }

  return value
}

function normalizeBaseUrl(value: string, name: string): URL {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new StorageError(
      'CONFIGURATION_INVALID',
      `${name} must be an absolute HTTP URL.`,
    )
  }

  if (
    (url.protocol !== 'http:' && url.protocol !== 'https:') ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new StorageError(
      'CONFIGURATION_INVALID',
      `${name} must be an absolute HTTP URL without credentials, query, or hash.`,
    )
  }

  url.pathname = url.pathname.replace(/\/+$/u, '')
  return url
}

function serializeBaseUrl(url: URL): string {
  return url.toString().replace(/\/$/u, '')
}

function readMaxUploadBytes(environment: Environment): number {
  const value = environment.DOSVIT_MAX_UPLOAD_BYTES?.trim()
  if (!value) {
    return DEFAULT_MAX_UPLOAD_BYTES
  }

  const parsed = Number(value)
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw new StorageError(
      'CONFIGURATION_INVALID',
      'DOSVIT_MAX_UPLOAD_BYTES must be a positive integer.',
    )
  }

  return parsed
}

export function readObjectStorageConfig(
  environment: Environment,
): ObjectStorageConfig {
  const endpoint = serializeBaseUrl(
    normalizeBaseUrl(
      requireValue(environment, 'DOSVIT_S3_ENDPOINT'),
      'DOSVIT_S3_ENDPOINT',
    ),
  )
  /*
   * A store reached over a private network has two names: the one this
   * process dials, and the one a browser can resolve. They are the same on a
   * loopback installation and differ the moment the store sits behind a
   * service name, so the download URLs we hand out are signed against the
   * public one — the signature covers the host, and a browser sending a
   * different `Host` than we signed is rejected by the gateway.
   */
  const publicEndpoint = environment.DOSVIT_S3_PUBLIC_ENDPOINT?.trim()

  return {
    endpoint,
    publicEndpoint: publicEndpoint
      ? serializeBaseUrl(
          normalizeBaseUrl(publicEndpoint, 'DOSVIT_S3_PUBLIC_ENDPOINT'),
        )
      : endpoint,
    accessKeyId: requireValue(environment, 'DOSVIT_S3_ACCESS_KEY'),
    secretAccessKey: requireValue(environment, 'DOSVIT_S3_SECRET_KEY'),
    region: requireValue(environment, 'DOSVIT_S3_REGION'),
    bucket: requireValue(environment, 'DOSVIT_S3_BUCKET'),
    maxUploadBytes: readMaxUploadBytes(environment),
  }
}

function isLoopbackHostname(hostname: string): boolean {
  return (
    hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]'
  )
}

export function readImagorConfig(environment: Environment): ImagorConfig {
  const baseUrl = normalizeBaseUrl(
    requireValue(environment, 'DOSVIT_IMAGOR_PUBLIC_URL'),
    'DOSVIT_IMAGOR_PUBLIC_URL',
  )
  const unsafe = environment.DOSVIT_IMAGOR_UNSAFE?.trim() === 'true'

  if (unsafe) {
    if (!isLoopbackHostname(baseUrl.hostname)) {
      throw new StorageError(
        'CONFIGURATION_INVALID',
        'Unsigned Imagor URLs are allowed only for a loopback endpoint.',
      )
    }

    return {
      baseUrl: serializeBaseUrl(baseUrl),
      mode: 'unsafe-local',
    }
  }

  const secret = requireValue(environment, 'DOSVIT_IMAGOR_SECRET')
  if (secret.length < 32) {
    throw new StorageError(
      'CONFIGURATION_INVALID',
      'DOSVIT_IMAGOR_SECRET must contain at least 32 characters.',
    )
  }

  return {
    baseUrl: serializeBaseUrl(baseUrl),
    mode: 'signed',
    secret,
  }
}
