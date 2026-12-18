import {
  type ComputedRef,
  computed,
  type InjectionKey,
  inject,
  type MaybeRefOrGetter,
  onBeforeUnmount,
  onMounted,
  provide,
  ref,
  toValue,
} from 'vue'
import { onBeforeRouteLeave } from 'vue-router'

const unsavedChangesMessage =
  'Є незбережені зміни. Залишити сторінку без збереження?'

type ConfirmLeave = (message: string) => boolean
type BeforeUnloadBoundaryEvent = {
  preventDefault(): void
  returnValue: boolean
}

export type UnsavedChangesBoundary = {
  readonly hasChanges: ComputedRef<boolean>
  readonly markSaved: () => void
  readonly canLeave: () => boolean
  readonly beforeUnload: (event: BeforeUnloadBoundaryEvent) => void
}

export type UnsavedChangesRegistration = {
  readonly hasChanges: ComputedRef<boolean>
  readonly unregister: () => void
}

export type UnsavedChangesRegistry = {
  readonly hasChanges: ComputedRef<boolean>
  readonly register: <T>(
    key: string,
    source: MaybeRefOrGetter<T>,
  ) => UnsavedChangesRegistration
  readonly markSaved: (key: string) => void
  readonly canDiscard: {
    (): boolean
    (key: string): boolean
  }
}

export type RegisteredUnsavedChanges = Pick<
  UnsavedChangesBoundary,
  'hasChanges' | 'markSaved'
> & {
  readonly canDiscard: () => boolean
}

function snapshot(value: unknown): string {
  return JSON.stringify(value) ?? 'undefined'
}

function browserConfirm(message: string): boolean {
  return globalThis.confirm(message)
}

/**
 * Tracks a JSON-compatible form value against its last successfully saved state.
 * The explicit boundary is also usable without component lifecycle hooks in tests.
 */
export function createUnsavedChangesBoundary<T>(
  source: MaybeRefOrGetter<T>,
  confirmLeave: ConfirmLeave = browserConfirm,
): UnsavedChangesBoundary {
  const savedSnapshot = ref(snapshot(toValue(source)))
  const hasChanges = computed(
    () => snapshot(toValue(source)) !== savedSnapshot.value,
  )

  function markSaved(): void {
    savedSnapshot.value = snapshot(toValue(source))
  }

  function canLeave(): boolean {
    return !hasChanges.value || confirmLeave(unsavedChangesMessage)
  }

  function beforeUnload(event: BeforeUnloadBoundaryEvent): void {
    if (!hasChanges.value) {
      return
    }
    event.preventDefault()
    event.returnValue = true
  }

  return { hasChanges, markSaved, canLeave, beforeUnload }
}

/** Registers route and browser-exit protection for a form component. */
export function useUnsavedChanges<T>(
  source: MaybeRefOrGetter<T>,
): Pick<UnsavedChangesBoundary, 'hasChanges' | 'markSaved' | 'canLeave'> {
  const boundary = createUnsavedChangesBoundary(source)

  onBeforeRouteLeave(boundary.canLeave)
  onMounted(() =>
    globalThis.addEventListener('beforeunload', boundary.beforeUnload),
  )
  onBeforeUnmount(() =>
    globalThis.removeEventListener('beforeunload', boundary.beforeUnload),
  )

  return {
    hasChanges: boundary.hasChanges,
    markSaved: boundary.markSaved,
    canLeave: boundary.canLeave,
  }
}

/**
 * Owns independently saveable drafts behind one route and browser boundary.
 * Registering a draft captures its current value as that draft's baseline.
 */
export function useUnsavedChangesRegistry(): UnsavedChangesRegistry {
  const drafts = new Map<string, UnsavedChangesBoundary>()
  const membershipVersion = ref(0)
  const aggregateSource = computed(() => {
    // Map membership is not reactive; individual boundary state is reactive.
    membershipVersion.value
    return [...drafts.values()].some((draft) => draft.hasChanges.value)
  })
  const { hasChanges, canLeave } = useUnsavedChanges(aggregateSource)

  function requireDraft(key: string): UnsavedChangesBoundary {
    const draft = drafts.get(key)
    if (!draft) {
      throw new Error(`Unsaved changes draft "${key}" is not registered.`)
    }
    return draft
  }

  function register<T>(
    key: string,
    source: MaybeRefOrGetter<T>,
  ): UnsavedChangesRegistration {
    if (!key.trim()) {
      throw new Error('Unsaved changes draft key must not be empty.')
    }
    if (drafts.has(key)) {
      throw new Error(`Unsaved changes draft "${key}" is already registered.`)
    }

    const boundary = createUnsavedChangesBoundary(source)
    drafts.set(key, boundary)
    membershipVersion.value += 1
    let registered = true

    return {
      hasChanges: boundary.hasChanges,
      unregister: () => {
        if (!registered) {
          return
        }
        registered = false
        if (drafts.get(key) === boundary) {
          drafts.delete(key)
          membershipVersion.value += 1
        }
      },
    }
  }

  function canDiscard(): boolean
  function canDiscard(key: string): boolean
  function canDiscard(key?: string): boolean {
    return key === undefined ? canLeave() : requireDraft(key).canLeave()
  }

  return {
    hasChanges,
    register,
    markSaved: (key) => requireDraft(key).markSaved(),
    canDiscard,
  }
}

const unsavedChangesRegistryKey: InjectionKey<UnsavedChangesRegistry> = Symbol(
  'dosvit-unsaved-changes-registry',
)

/** Creates the page registry and exposes it to nested editor components. */
export function provideUnsavedChangesRegistry(): UnsavedChangesRegistry {
  const registry = useUnsavedChangesRegistry()
  provide(unsavedChangesRegistryKey, registry)
  return registry
}

/** Registers a child component draft in the nearest page registry. */
export function useRegisteredUnsavedChanges<T>(
  key: string,
  source: MaybeRefOrGetter<T>,
): RegisteredUnsavedChanges {
  const registry = inject(unsavedChangesRegistryKey)
  if (!registry) {
    throw new Error(
      'No unsaved changes registry was provided for this editor component.',
    )
  }

  const registration = registry.register(key, source)
  onBeforeUnmount(registration.unregister)

  return {
    hasChanges: registration.hasChanges,
    markSaved: () => registry.markSaved(key),
    canDiscard: () => registry.canDiscard(key),
  }
}
