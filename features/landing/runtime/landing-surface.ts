import type { LandingContributionKey } from '@dosvit/contracts/landing'
import type { Component, InjectionKey } from 'vue'
import { inject } from 'vue'

export type LandingMunicipalityPresentation = {
  readonly name: string
  readonly region: string | null
  readonly logoUrl: string | null
}

export type LandingShortcutPresentation = {
  readonly featureKey: string
  readonly label: string
  readonly path: string
  readonly icon: string | null
  readonly isEnabled: boolean
}

export type LandingContributionComponents = Readonly<
  Partial<Record<LandingContributionKey, Component>>
>

export type CompleteLandingContributionComponents = Readonly<
  Record<LandingContributionKey, Component>
>

export type LandingSurfaceBindings = {
  readonly municipality: LandingMunicipalityPresentation
  readonly shortcuts: Readonly<Record<string, LandingShortcutPresentation>>
  readonly contributions: LandingContributionComponents
}

export const landingSurfaceBindingsKey: InjectionKey<LandingSurfaceBindings> =
  Symbol('dosvit.landing.surface-bindings')

const fallbackBindings: LandingSurfaceBindings = {
  municipality: {
    name: 'Громада',
    region: null,
    logoUrl: null,
  },
  shortcuts: {},
  contributions: {},
}

/**
 * The public host supplies branding, compiled feature metadata, and statically
 * imported owner components. Landing never discovers these at runtime.
 */
export const useLandingSurfaceBindings = (): LandingSurfaceBindings =>
  inject(landingSurfaceBindingsKey, fallbackBindings)
