/*
 * Writes the `infra/.env` that the containerised stack reads.
 *
 * Compose resolves `${…}` against the project directory's `.env`, and the
 * project directory is the one holding the compose file — `infra`, not the
 * repository root. The root `.env` belongs to `bun run dev`; this one belongs
 * to `bun run stack:up`, and keeping them apart means generating credentials
 * for a deployment cannot rotate the ones a developer is already running
 * against.
 *
 * Every value has a working default in `compose.yaml`, so the stack starts
 * without this file. What it buys is credentials that are not published in
 * this repository — which stops being optional the moment object storage and
 * image transforms are routed onto the internet.
 *
 *   bun run stack:env
 *   bun run stack:env -- --host hromada.example.org
 *   bun run stack:env -- --rotate
 */
import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const target = fileURLToPath(new URL('.env', import.meta.url))

type Argument = { readonly host?: string; readonly rotate: boolean }

const parseArguments = (argv: readonly string[]): Argument => {
  let host: string | undefined
  let rotate = false

  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index]
    if (value === '--rotate') {
      rotate = true
      continue
    }
    if (value === '--host') {
      host = argv[index + 1]
      index += 1
      continue
    }
    if (value?.startsWith('--host=')) {
      host = value.slice('--host='.length)
      continue
    }
    throw new Error(`Unrecognized argument: ${value}`)
  }

  if (host !== undefined && !/^[a-z0-9.-]+$/u.test(host)) {
    throw new Error('--host must be a hostname.')
  }

  return { ...(host ? { host } : {}), rotate }
}

/*
 * base64url, so a value can sit unquoted in an env file, be pasted into a
 * connection string, and survive a shell without escaping.
 */
const secret = (bytes: number): string =>
  randomBytes(bytes).toString('base64url')

/*
 * A Logto identifier: its `id` columns are `varchar(21)` and its own
 * generator draws 21 lowercase alphanumerics. Client and organization
 * identifiers are chosen here, before Logto exists, so that every consumer can
 * be told them up front and the bootstrap can converge on them.
 */
const logtoId = (): string => {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789'
  return [...randomBytes(21)]
    .map((byte) => alphabet[byte % alphabet.length])
    .join('')
}

/** Reads the values already in the file so a re-run does not rotate them. */
const readExisting = (): ReadonlyMap<string, string> => {
  if (!existsSync(target)) {
    return new Map()
  }

  const entries = new Map<string, string>()
  for (const line of readFileSync(target, 'utf8').split('\n')) {
    const match = /^([A-Z0-9_]+)=(.*)$/u.exec(line.trim())
    if (match?.[1] && match[2] !== undefined) {
      entries.set(match[1], match[2])
    }
  }
  return entries
}

/*
 * PostgreSQL applies `POSTGRES_PASSWORD` once, while it initialises its data
 * directory, and ignores it on every later start. So on a machine whose
 * cluster already exists, inventing an administrator password would not
 * change the cluster — it would only stop the seeder from logging in to it.
 *
 * The volume decides, not the flag: while it exists the password is whatever
 * the cluster was built with, which is the previous file's value or, if there
 * was no previous file, the compose default. `--rotate` cannot overrule that;
 * `bun run stack:reset` drops the volume and then it can.
 */
const composeVolume = 'dosvit_dosvit-postgres'
const clusterAlreadyInitialised = (): boolean => {
  try {
    return (
      Bun.spawnSync(['docker', 'volume', 'inspect', composeVolume], {
        stderr: 'ignore',
        stdout: 'ignore',
      }).exitCode === 0
    )
  } catch {
    // No Docker on this machine yet: nothing has been initialised.
    return false
  }
}

const existing = readExisting()
const { host, rotate } = parseArguments(process.argv.slice(2))
const inheritedAdminPassword = clusterAlreadyInitialised()
  ? (existing.get('DOSVIT_POSTGRES_ADMIN_PASSWORD') ?? 'postgres')
  : undefined

/*
 * Existing values win unless `--rotate` is passed. The PostgreSQL
 * administrator password is the reason this matters: the container applies it
 * once, when the volume is initialised, so rotating it against a fleet that
 * already exists locks the seeder out of its own database.
 */
const keep = (name: string, generate: () => string): string =>
  (!rotate && existing.get(name)) || generate()

const deploymentHost =
  host ?? existing.get('DEPLOYMENT_HOST') ?? 'dosvit.orb.local'
const deploymentScheme = existing.get('DEPLOYMENT_SCHEME') ?? 'https'
const hostChanged =
  host !== undefined && host !== existing.get('DEPLOYMENT_HOST')

/*
 * Values that follow from the host — origins, callback URLs, the identity
 * hostname. They are recomputed when the host changes and otherwise kept, so
 * an operator who edits one by hand is not overruled by the next run.
 */
const derive = (name: string, value: string): string =>
  (!hostChanged && existing.get(name)) || value

const publicOrigin = `${deploymentScheme}://${deploymentHost}`
const adminOrigin = `${deploymentScheme}://admin.${deploymentHost}`

const settings: readonly (readonly [string, string, string])[] = [
  ['Deployment', 'DEPLOYMENT_HOST', deploymentHost],
  ['', 'DEPLOYMENT_SCHEME', deploymentScheme],
  [
    '',
    'DEPLOYMENT_CERT_RESOLVER',
    existing.get('DEPLOYMENT_CERT_RESOLVER') ?? 'letsencrypt',
  ],
  [
    '',
    'DEPLOYMENT_NETWORK',
    existing.get('DEPLOYMENT_NETWORK') ?? 'dokploy-network',
  ],

  [
    'PostgreSQL. The administrator password is applied when the volume is\n# first created; changing it later needs `bun run stack:reset`.',
    'DOSVIT_POSTGRES_ADMIN_PASSWORD',
    inheritedAdminPassword ??
      keep('DOSVIT_POSTGRES_ADMIN_PASSWORD', () => secret(24)),
  ],

  [
    'Fleet role passwords. Re-applied on every `db:bootstrap`, so these can be\n# rotated against an existing fleet.',
    'DOSVIT_PLATFORM_PASSWORD',
    keep('DOSVIT_PLATFORM_PASSWORD', () => secret(24)),
  ],
  [
    '',
    'DOSVIT_TEST_TENANT_PASSWORD',
    keep('DOSVIT_TEST_TENANT_PASSWORD', () => secret(24)),
  ],
  [
    '',
    'DOSVIT_TEST_TENANT_2_PASSWORD',
    keep('DOSVIT_TEST_TENANT_2_PASSWORD', () => secret(24)),
  ],
  [
    '',
    'DOSVIT_TEST_TENANT_3_PASSWORD',
    keep('DOSVIT_TEST_TENANT_3_PASSWORD', () => secret(24)),
  ],
  [
    '',
    'DOSVIT_LOGTO_DATABASE_PASSWORD',
    keep('DOSVIT_LOGTO_DATABASE_PASSWORD', () => secret(24)),
  ],

  [
    'Object storage and image transforms. Both are reachable from a browser\n# once the Traefik overlay routes them, which is why the stack refuses to\n# start routed while they hold their published defaults.',
    'DOSVIT_S3_ACCESS_KEY',
    keep('DOSVIT_S3_ACCESS_KEY', () => `dosvit-${secret(9)}`),
  ],
  ['', 'DOSVIT_S3_SECRET_KEY', keep('DOSVIT_S3_SECRET_KEY', () => secret(32))],
  ['', 'DOSVIT_IMAGOR_SECRET', keep('DOSVIT_IMAGOR_SECRET', () => secret(32))],

  [
    'Identity hostnames and origins, derived from the deployment host. The\n# routed stack builds authentication in, so these must be HTTPS origins.',
    'DOSVIT_IDENTITY_HOST',
    derive('DOSVIT_IDENTITY_HOST', `id.${deploymentHost}`),
  ],
  [
    '',
    'DOSVIT_LOGTO_ENDPOINT',
    derive(
      'DOSVIT_LOGTO_ENDPOINT',
      `${deploymentScheme}://id.${deploymentHost}`,
    ),
  ],
  [
    '',
    'DOSVIT_LOGTO_API_RESOURCE',
    derive(
      'DOSVIT_LOGTO_API_RESOURCE',
      `${deploymentScheme}://api.${deploymentHost}`,
    ),
  ],
  [
    '',
    'DOSVIT_PUBLIC_PUBLIC_ORIGIN',
    derive('DOSVIT_PUBLIC_PUBLIC_ORIGIN', publicOrigin),
  ],
  [
    '',
    'DOSVIT_ADMIN_PUBLIC_ORIGIN',
    derive('DOSVIT_ADMIN_PUBLIC_ORIGIN', adminOrigin),
  ],
  [
    '',
    'DOSVIT_ADMIN_WHITELIST_DOMAINS',
    derive('DOSVIT_ADMIN_WHITELIST_DOMAINS', `.${deploymentHost}`),
  ],
  [
    '',
    'DOSVIT_LOGTO_PUBLIC_REDIRECT_URIS',
    derive(
      'DOSVIT_LOGTO_PUBLIC_REDIRECT_URIS',
      `${publicOrigin}/auth/callback`,
    ),
  ],
  [
    '',
    'DOSVIT_LOGTO_PUBLIC_POST_LOGOUT_REDIRECT_URIS',
    derive('DOSVIT_LOGTO_PUBLIC_POST_LOGOUT_REDIRECT_URIS', publicOrigin),
  ],
  [
    '',
    'DOSVIT_LOGTO_ADMIN_REDIRECT_URIS',
    derive(
      'DOSVIT_LOGTO_ADMIN_REDIRECT_URIS',
      `${adminOrigin}/oauth2/callback`,
    ),
  ],
  [
    '',
    'DOSVIT_LOGTO_ADMIN_POST_LOGOUT_REDIRECT_URIS',
    derive('DOSVIT_LOGTO_ADMIN_POST_LOGOUT_REDIRECT_URIS', adminOrigin),
  ],

  [
    'Logto clients. The routed stack writes these into Logto before it starts,\n# so they are chosen here rather than read back from a Console. Rotating an\n# identifier leaves the previous client behind in Logto; rotating a secret\n# does not.',
    'DOSVIT_LOGTO_MANAGEMENT_CLIENT_ID',
    keep('DOSVIT_LOGTO_MANAGEMENT_CLIENT_ID', logtoId),
  ],
  [
    '',
    'DOSVIT_LOGTO_MANAGEMENT_CLIENT_SECRET',
    keep('DOSVIT_LOGTO_MANAGEMENT_CLIENT_SECRET', () => secret(32)),
  ],
  [
    '',
    'DOSVIT_LOGTO_PUBLIC_APPLICATION_ID',
    keep('DOSVIT_LOGTO_PUBLIC_APPLICATION_ID', logtoId),
  ],
  [
    '',
    'DOSVIT_PUBLIC_LOGTO_APP_SECRET',
    keep('DOSVIT_PUBLIC_LOGTO_APP_SECRET', () => secret(32)),
  ],
  [
    '',
    'DOSVIT_PUBLIC_LOGTO_COOKIE_ENCRYPTION_KEY',
    keep('DOSVIT_PUBLIC_LOGTO_COOKIE_ENCRYPTION_KEY', () => secret(32)),
  ],
  [
    '',
    'DOSVIT_LOGTO_ADMIN_APPLICATION_ID',
    keep('DOSVIT_LOGTO_ADMIN_APPLICATION_ID', logtoId),
  ],
  [
    '',
    'DOSVIT_LOGTO_ADMIN_APPLICATION_SECRET',
    keep('DOSVIT_LOGTO_ADMIN_APPLICATION_SECRET', () => secret(32)),
  ],
  [
    '',
    'DOSVIT_OAUTH2_PROXY_COOKIE_SECRET',
    keep('DOSVIT_OAUTH2_PROXY_COOKIE_SECRET', () => secret(32)),
  ],
  [
    '',
    'DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID',
    keep('DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID', logtoId),
  ],

  [
    'Fictional sign-in accounts the identity graph creates. These reach the\n# internet on the routed stack, so they are never the repository defaults.',
    'DOSVIT_TEST_HROMADA_ADMIN_PASSWORD',
    keep('DOSVIT_TEST_HROMADA_ADMIN_PASSWORD', () => secret(18)),
  ],
  [
    '',
    'DOSVIT_TEST_HROMADA_CITIZEN_PASSWORD',
    keep('DOSVIT_TEST_HROMADA_CITIZEN_PASSWORD', () => secret(18)),
  ],
]

const lines = [
  '# Generated by `bun run stack:env`. Not tracked, not a template: it holds',
  '# this installation’s credentials for the containerised stack.',
  '#',
  '# Compose reads it because `infra` is the project directory. The repository',
  '# root `.env` is a different file for a different job (`bun run dev`).',
  '#',
  '# Re-running preserves what is already here; `--rotate` replaces it.',
]

for (const [section, name, value] of settings) {
  if (section) {
    lines.push('', `# ${section}`)
  }
  lines.push(`${name}=${value}`)
}
// Keep self-hosted settings managed outside this generator (ACME, SMTP, etc.).
const managed = new Set(settings.map(([, name]) => name))
for (const [name, value] of existing) {
  if (!managed.has(name)) lines.push(`${name}=${value}`)
}
lines.push('')

// Owner-only: every line of it is a credential.
writeFileSync(target, lines.join('\n'), { encoding: 'utf8', mode: 0o600 })

const generated = settings.filter(
  ([, name, value]) => existing.get(name) !== value,
).length

console.info(
  `${existing.size === 0 ? 'Wrote' : 'Updated'} infra/.env — ${settings.length} settings, ${generated} newly generated.`,
)
console.info(`Deployment host: ${deploymentHost}`)
if (hostChanged && existing.size > 0) {
  console.info(
    'Host changed; identity origins and callback URLs were re-derived.',
  )
}
if (existing.size > 0 && !rotate && generated > 0) {
  console.info('Existing values were preserved; pass --rotate to replace them.')
}
if (inheritedAdminPassword) {
  console.info(
    'Kept the administrator password the cluster was initialised with; PostgreSQL cannot be told a new one while its volume exists. `bun run stack:reset` starts over.',
  )
}
