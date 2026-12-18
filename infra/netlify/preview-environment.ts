import { createHmac } from 'node:crypto'

/*
 * The single source of truth for what a Netlify deploy preview runs as.
 *
 * Netlify hands the deploy one thing — a Postgres connection string, per
 * branch, in `NETLIFY_DB_URL` — and DOSVIT needs rather more than that: a
 * platform database, three fictional tenant databases, a role per tenant, an
 * object store and an image endpoint. Everything but the connection string is
 * derived here, by the build that seeds the fleet and by the function that
 * serves it, so the two cannot drift into a preview that builds and then
 * cannot connect.
 *
 * Database and role *names* keep their repository defaults deliberately: the
 * seeder refuses any tenant whose name lacks a standalone `test` token, and a
 * preview is exactly the fictional fleet that guard is written for.
 */

export type Environment = Readonly<Record<string, string | undefined>>

/** Path-style bucket segment; the preview's object endpoint is a static tree. */
export const previewBucket = 'dosvit-preview-images'

/** Where the published site keeps the seeded originals, relative to its root. */
export const previewObjectRoot = `__s3/${previewBucket}`

const databaseUrlVariables = [
  // Netlify DB, in the order Netlify has used for the variable.
  'NETLIFY_DB_URL',
  'NETLIFY_DATABASE_URL',
  // An explicit escape hatch for a preview pointed at a database of your own.
  'DOSVIT_PREVIEW_DATABASE_URL',
] as const

export class PreviewEnvironmentError extends Error {}

export const readPreviewDatabaseUrl = (environment: Environment): URL => {
  const name = databaseUrlVariables.find((variable) =>
    environment[variable]?.trim(),
  )
  if (!name) {
    throw new PreviewEnvironmentError(
      `No preview database is configured. Provision one with \`netlify db init\`, or set ${databaseUrlVariables.join(' / ')}.`,
    )
  }

  const value = environment[name]?.trim() ?? ''
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new PreviewEnvironmentError(`${name} is not an absolute URL.`)
  }

  if (!['postgres:', 'postgresql:'].includes(url.protocol)) {
    throw new PreviewEnvironmentError(`${name} must be a PostgreSQL URL.`)
  }
  if (!url.username || !url.password || !url.hostname) {
    throw new PreviewEnvironmentError(
      `${name} must carry a host and credentials.`,
    )
  }
  if (!/^[a-z][a-z0-9_]{0,62}$/u.test(previewAdminDatabase(url))) {
    throw new PreviewEnvironmentError(
      `${name} must name a database the provisioner can address safely.`,
    )
  }

  return url
}

const previewAdminDatabase = (database: URL): string =>
  decodeURIComponent(database.pathname.replace(/^\//u, ''))

/*
 * Every secret the preview needs beyond the connection string is derived from
 * the connection string's own password. Nothing has to be configured, the
 * build and the function agree without sharing state — and a preview database
 * reachable from the public internet is not sitting behind a role password
 * that anybody can read out of this repository.
 */
const derive = (seed: string, label: string): string =>
  createHmac('sha256', seed)
    .update(`dosvit-preview-v1:${label}`)
    .digest('base64url')
    .slice(0, 32)

/**
 * Everything needed to reach the preview's fleet: the cluster, the
 * administrator that provisions it, and the derived role passwords.
 */
export const createPreviewDatabaseEnvironment = (
  environment: Environment,
): Record<string, string> => {
  const database = readPreviewDatabaseUrl(environment)
  const seed = decodeURIComponent(database.password)

  return {
    DOSVIT_POSTGRES_HOST: database.hostname,
    DOSVIT_POSTGRES_PORT: database.port || '5432',
    /*
     * A managed cluster is reached across the public internet and refuses an
     * unencrypted connection, so TLS with a verified certificate is the
     * default. Only an explicit `sslmode=disable` in the URL — a preview
     * pointed at a loopback database during development — turns it off.
     */
    DOSVIT_POSTGRES_SSLMODE:
      database.searchParams.get('sslmode') === 'disable'
        ? 'disable'
        : 'verify-full',
    DOSVIT_POSTGRES_ADMIN_DATABASE: previewAdminDatabase(database),
    DOSVIT_POSTGRES_ADMIN_USER: decodeURIComponent(database.username),
    DOSVIT_POSTGRES_ADMIN_PASSWORD: seed,

    DOSVIT_PLATFORM_PASSWORD: derive(seed, 'platform'),
    DOSVIT_TEST_TENANT_PASSWORD: derive(seed, 'tenant-1'),
    DOSVIT_TEST_TENANT_2_PASSWORD: derive(seed, 'tenant-2'),
    DOSVIT_TEST_TENANT_3_PASSWORD: derive(seed, 'tenant-3'),
    DOSVIT_LOGTO_DATABASE_PASSWORD: derive(seed, 'logto'),
  }
}

/**
 * The database settings plus the object and image endpoints, which hang off
 * whichever origin the preview was reached on.
 */
export const createPreviewRuntimeEnvironment = (
  environment: Environment,
  origin: string,
): Record<string, string> => {
  const seed = decodeURIComponent(readPreviewDatabaseUrl(environment).password)
  const base = new URL(origin).origin

  return {
    ...createPreviewDatabaseEnvironment(environment),

    /*
     * Netlify hosts no object store and no Imagor. The seeded originals are
     * published as static assets, so the API signs URLs exactly as it does
     * against versity and the preview answers them: `/__s3` from the CDN
     * directly, and image transforms through a function that maps the request
     * back onto the original it was derived from.
     *
     * The image endpoint keeps its reserved `/.netlify/functions/` URL rather
     * than a tidy `/__imagor`. Netlify matches functions before redirects and
     * before static assets, and Nitro's SSR handler already claims `/*`;
     * a second function on a prettier path would be racing it for the request.
     */
    DOSVIT_S3_ENDPOINT: `${base}/__s3`,
    DOSVIT_S3_BUCKET: previewBucket,
    DOSVIT_S3_REGION: 'us-east-1',
    DOSVIT_S3_ACCESS_KEY: derive(seed, 's3-access-key'),
    DOSVIT_S3_SECRET_KEY: derive(seed, 's3-secret-key'),
    DOSVIT_IMAGOR_PUBLIC_URL: `${base}/.netlify/functions/imagor`,
    DOSVIT_IMAGOR_UNSAFE: 'false',
    DOSVIT_IMAGOR_SECRET: derive(seed, 'imagor'),

    DOSVIT_DEPLOYMENT_ENVIRONMENT: 'preview',
    DOSVIT_API_APP_VERSION: environment.COMMIT_REF?.slice(0, 12) ?? 'preview',
  }
}
