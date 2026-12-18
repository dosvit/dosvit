import { publicAuthRuntimeOverrides } from '../../auth/runtime-environment'

/*
 * Runs once, before the first request: validates the deployment's `DOSVIT_*`
 * identity settings and hands them to Nitro as the `NUXT_*` overrides it
 * applies to every request's runtime config. See `auth/runtime-environment`.
 *
 * Whether the Logto module is compiled in was decided at build time, so a
 * deployment that disagrees with its image cannot work and stops here.
 */
export default defineNitroPlugin(() => {
  const overrides = publicAuthRuntimeOverrides(process.env)
  const builtWithAuth = Boolean(
    useRuntimeConfig().public.dosvitPublicAuthEnabled,
  )
  const runsWithAuth = Object.keys(overrides).length > 0

  if (builtWithAuth !== runsWithAuth) {
    throw new Error(
      builtWithAuth
        ? 'Public Web was built with authentication but started without DOSVIT_PUBLIC_AUTH_ENABLED=true and its identity settings.'
        : 'Public Web was built without authentication; rebuild with DOSVIT_PUBLIC_AUTH_ENABLED=true before enabling it at runtime.',
    )
  }

  Object.assign(process.env, overrides)
})
