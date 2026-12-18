import { computed } from 'vue'

export const publicAccessibilityCookieName = 'dosvit-accessibility'
export const publicFontScaleCookieName = 'dosvit-font-scale'
export const publicColorSchemeCookieName = 'dosvit-color-scheme'

export type PublicAccessibilityMode = 'default' | 'high-contrast'
export type PublicFontScale = 0 | 1 | 2 | 3 | 4
/* `auto` follows the operating system, which is what most people want and
   what the stylesheet does with no attribute at all. */
export type PublicColorScheme = 'auto' | 'light' | 'dark'

const publicColorSchemeOrder: readonly PublicColorScheme[] = [
  'auto',
  'light',
  'dark',
]

export function normalizePublicColorScheme(value: unknown): PublicColorScheme {
  return value === 'light' || value === 'dark' ? value : 'auto'
}

export function nextPublicColorScheme(
  scheme: PublicColorScheme,
): PublicColorScheme {
  const index = publicColorSchemeOrder.indexOf(scheme)
  return publicColorSchemeOrder[
    (index + 1) % publicColorSchemeOrder.length
  ] as PublicColorScheme
}

const accessibilityCookieLifetimeSeconds = 60 * 60 * 24 * 365

export function normalizePublicAccessibilityMode(
  value: unknown,
): PublicAccessibilityMode {
  return value === 'high-contrast' ? 'high-contrast' : 'default'
}

export function nextPublicAccessibilityMode(
  mode: PublicAccessibilityMode,
): PublicAccessibilityMode {
  return mode === 'high-contrast' ? 'default' : 'high-contrast'
}

export function normalizePublicFontScale(value: unknown): PublicFontScale {
  const parsed =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && /^\d$/u.test(value)
        ? Number(value)
        : Number.NaN

  return Number.isInteger(parsed) && parsed >= 0 && parsed <= 4
    ? (parsed as PublicFontScale)
    : 0
}

export function changePublicFontScale(
  scale: PublicFontScale,
  direction: -1 | 1,
): PublicFontScale {
  return Math.min(4, Math.max(0, scale + direction)) as PublicFontScale
}

export function usePublicAccessibility() {
  const storedMode = useCookie<string>(publicAccessibilityCookieName, {
    default: () => 'default',
    maxAge: accessibilityCookieLifetimeSeconds,
    path: '/',
    sameSite: 'lax',
    secure: import.meta.env.PROD,
  })
  const storedColorScheme = useCookie<string>(publicColorSchemeCookieName, {
    default: () => 'auto',
    maxAge: accessibilityCookieLifetimeSeconds,
    path: '/',
    sameSite: 'lax',
    secure: import.meta.env.PROD,
  })
  const storedFontScale = useCookie<string>(publicFontScaleCookieName, {
    default: () => '0',
    maxAge: accessibilityCookieLifetimeSeconds,
    path: '/',
    sameSite: 'lax',
    secure: import.meta.env.PROD,
  })
  const mode = computed(() =>
    normalizePublicAccessibilityMode(storedMode.value),
  )
  const isHighContrast = computed(() => mode.value === 'high-contrast')
  const colorScheme = computed(() =>
    normalizePublicColorScheme(storedColorScheme.value),
  )
  const fontScale = computed(() =>
    normalizePublicFontScale(storedFontScale.value),
  )
  const canDecreaseFontScale = computed(() => fontScale.value > 0)
  const canIncreaseFontScale = computed(() => fontScale.value < 4)

  function toggle(): void {
    storedMode.value = nextPublicAccessibilityMode(mode.value)
  }

  function cycleColorScheme(): void {
    storedColorScheme.value = nextPublicColorScheme(colorScheme.value)
  }

  function decreaseFontScale(): void {
    storedFontScale.value = String(changePublicFontScale(fontScale.value, -1))
  }

  function increaseFontScale(): void {
    storedFontScale.value = String(changePublicFontScale(fontScale.value, 1))
  }

  return {
    canDecreaseFontScale,
    canIncreaseFontScale,
    colorScheme,
    cycleColorScheme,
    decreaseFontScale,
    fontScale,
    increaseFontScale,
    isHighContrast,
    mode,
    toggle,
  }
}
