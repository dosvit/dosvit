import { z } from 'zod'

const localDatabaseEnvironmentSchema = z.object({
  DOSVIT_LOCAL_INSTALLATION_ID: z.preprocess(
    (value) =>
      typeof value === 'string' && value.trim() === '' ? undefined : value,
    z
      .string()
      .regex(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu,
      )
      .optional(),
  ),
  DOSVIT_POSTGRES_HOST: z.string().min(1).default('127.0.0.1'),
  DOSVIT_POSTGRES_PORT: z.coerce
    .number()
    .int()
    .min(1)
    .max(65_535)
    .default(54_329),
  /*
   * The fictional fleet normally lives in the loopback Compose cluster, where
   * there is nothing to encrypt. A hosted rehearsal of that same fleet — the
   * seeded Netlify deploy preview — reaches a managed cluster across the
   * public internet, which refuses an unencrypted connection. Only the two
   * honest ends are offered: no TLS at all, or TLS with the certificate and
   * hostname verified, which is what `production-runtime` already demands.
   */
  DOSVIT_POSTGRES_SSLMODE: z
    .enum(['disable', 'verify-full'])
    .default('disable'),
  DOSVIT_POSTGRES_ADMIN_DATABASE: z.string().min(1).default('postgres'),
  DOSVIT_POSTGRES_ADMIN_USER: z.string().min(1).default('postgres'),
  DOSVIT_POSTGRES_ADMIN_PASSWORD: z.string().min(1).default('postgres'),
  DOSVIT_LOGTO_DATABASE: z.string().min(1).default('dosvit_logto'),
  DOSVIT_LOGTO_DATABASE_USER: z.string().min(1).default('dosvit_logto'),
  DOSVIT_LOGTO_DATABASE_PASSWORD: z
    .string()
    .min(12)
    .default('dosvit_logto_local'),
  DOSVIT_PLATFORM_DATABASE: z.string().min(1).default('dosvit_platform'),
  DOSVIT_PLATFORM_OWNER: z.string().min(1).default('dosvit_platform_owner'),
  DOSVIT_PLATFORM_USER: z.string().min(1).default('dosvit_platform'),
  DOSVIT_PLATFORM_PASSWORD: z.string().min(12).default('dosvit_platform_local'),
  DOSVIT_TEST_TENANT_DATABASE: z.string().min(1).default('dosvit_test_hromada'),
  DOSVIT_TEST_TENANT_OWNER: z
    .string()
    .min(1)
    .default('dosvit_test_hromada_owner'),
  DOSVIT_TEST_TENANT_USER: z.string().min(1).default('dosvit_test_hromada'),
  DOSVIT_TEST_TENANT_PASSWORD: z
    .string()
    .min(12)
    .default('dosvit_test_hromada_local'),
  DOSVIT_TEST_TENANT_2_DATABASE: z
    .string()
    .min(1)
    .default('dosvit_test_veselka'),
  DOSVIT_TEST_TENANT_2_OWNER: z
    .string()
    .min(1)
    .default('dosvit_test_veselka_owner'),
  DOSVIT_TEST_TENANT_2_USER: z.string().min(1).default('dosvit_test_veselka'),
  DOSVIT_TEST_TENANT_2_PASSWORD: z
    .string()
    .min(12)
    .default('dosvit_test_veselka_local'),
  DOSVIT_TEST_TENANT_3_DATABASE: z.string().min(1).default('dosvit_test_obrii'),
  DOSVIT_TEST_TENANT_3_OWNER: z
    .string()
    .min(1)
    .default('dosvit_test_obrii_owner'),
  DOSVIT_TEST_TENANT_3_USER: z.string().min(1).default('dosvit_test_obrii'),
  DOSVIT_TEST_TENANT_3_PASSWORD: z
    .string()
    .min(12)
    .default('dosvit_test_obrii_local'),
})

export type DatabaseIdentity = {
  readonly database: string
  readonly owner: string
  readonly user: string
  readonly password: string
}

export type LoginOwnerDatabaseIdentity = {
  readonly database: string
  readonly user: string
  readonly password: string
}

export type LocalDatabaseConfig = {
  readonly installationId: string | null
  readonly host: string
  readonly port: number
  readonly sslMode: 'disable' | 'verify-full'
  readonly admin: DatabaseIdentity
  readonly logto: LoginOwnerDatabaseIdentity
  readonly platform: DatabaseIdentity
  readonly testTenant: DatabaseIdentity
  readonly testTenants: readonly [
    DatabaseIdentity,
    DatabaseIdentity,
    DatabaseIdentity,
  ]
}

export const loadLocalDatabaseConfig = (
  environment: Record<string, string | undefined> = process.env,
): LocalDatabaseConfig => {
  const parsed = localDatabaseEnvironmentSchema.parse(environment)
  const testTenant = {
    database: parsed.DOSVIT_TEST_TENANT_DATABASE,
    owner: parsed.DOSVIT_TEST_TENANT_OWNER,
    user: parsed.DOSVIT_TEST_TENANT_USER,
    password: parsed.DOSVIT_TEST_TENANT_PASSWORD,
  }
  const secondTestTenant = {
    database: parsed.DOSVIT_TEST_TENANT_2_DATABASE,
    owner: parsed.DOSVIT_TEST_TENANT_2_OWNER,
    user: parsed.DOSVIT_TEST_TENANT_2_USER,
    password: parsed.DOSVIT_TEST_TENANT_2_PASSWORD,
  }
  const thirdTestTenant = {
    database: parsed.DOSVIT_TEST_TENANT_3_DATABASE,
    owner: parsed.DOSVIT_TEST_TENANT_3_OWNER,
    user: parsed.DOSVIT_TEST_TENANT_3_USER,
    password: parsed.DOSVIT_TEST_TENANT_3_PASSWORD,
  }

  return {
    installationId: parsed.DOSVIT_LOCAL_INSTALLATION_ID ?? null,
    host: parsed.DOSVIT_POSTGRES_HOST,
    port: parsed.DOSVIT_POSTGRES_PORT,
    sslMode: parsed.DOSVIT_POSTGRES_SSLMODE,
    admin: {
      database: parsed.DOSVIT_POSTGRES_ADMIN_DATABASE,
      owner: parsed.DOSVIT_POSTGRES_ADMIN_USER,
      user: parsed.DOSVIT_POSTGRES_ADMIN_USER,
      password: parsed.DOSVIT_POSTGRES_ADMIN_PASSWORD,
    },
    logto: {
      database: parsed.DOSVIT_LOGTO_DATABASE,
      user: parsed.DOSVIT_LOGTO_DATABASE_USER,
      password: parsed.DOSVIT_LOGTO_DATABASE_PASSWORD,
    },
    platform: {
      database: parsed.DOSVIT_PLATFORM_DATABASE,
      owner: parsed.DOSVIT_PLATFORM_OWNER,
      user: parsed.DOSVIT_PLATFORM_USER,
      password: parsed.DOSVIT_PLATFORM_PASSWORD,
    },
    testTenant,
    testTenants: [testTenant, secondTestTenant, thirdTestTenant],
  }
}

export const buildDatabaseUrl = (
  config: LocalDatabaseConfig,
  identity: LoginOwnerDatabaseIdentity,
): string => {
  const url = new URL('postgresql://localhost')
  url.hostname = config.host
  url.port = String(config.port)
  url.username = identity.user
  url.password = identity.password
  url.pathname = `/${identity.database}`
  /*
   * `sslmode=verify-full` is the one value node-postgres honours without a
   * deprecation warning and without relaxing verification: it enables TLS and
   * leaves `rejectUnauthorized` at its default of true.
   */
  if (config.sslMode !== 'disable') {
    url.searchParams.set('sslmode', config.sslMode)
  }
  return url.toString()
}
