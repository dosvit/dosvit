import { afterEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

import {
  createUnsavedChangesBoundary,
  provideUnsavedChangesRegistry,
  useRegisteredUnsavedChanges,
  useUnsavedChanges,
  useUnsavedChangesRegistry,
} from './unsaved-changes'

const lifecycle = vi.hoisted(() => ({
  beforeUnmount: [] as Array<() => void>,
  mounted: [] as Array<() => void>,
  provided: undefined as unknown,
  routeGuards: [] as Array<() => boolean>,
}))

vi.mock('vue', async (importOriginal) => {
  const vue = await importOriginal<typeof import('vue')>()
  return {
    ...vue,
    inject: () => lifecycle.provided,
    onBeforeUnmount: (callback: () => void) => {
      lifecycle.beforeUnmount.push(callback)
    },
    onMounted: (callback: () => void) => {
      lifecycle.mounted.push(callback)
    },
    provide: (_key: unknown, value: unknown) => {
      lifecycle.provided = value
    },
  }
})

vi.mock('vue-router', () => ({
  onBeforeRouteLeave: (guard: () => boolean) => {
    lifecycle.routeGuards.push(guard)
  },
}))

afterEach(() => {
  lifecycle.beforeUnmount.length = 0
  lifecycle.mounted.length = 0
  lifecycle.provided = undefined
  lifecycle.routeGuards.length = 0
  vi.unstubAllGlobals()
})

function beforeUnloadEvent(): {
  readonly event: BeforeUnloadEvent
  readonly wasPrevented: () => boolean
} {
  let prevented = false
  const event = {
    preventDefault: () => {
      prevented = true
    },
    returnValue: false,
  } as unknown as BeforeUnloadEvent
  return { event, wasPrevented: () => prevented }
}

describe('unsaved changes boundary', () => {
  it('tracks nested edits and resets the baseline after a successful save', () => {
    const draft = ref({ title: 'Initial', files: [{ id: 'one' }] })
    const boundary = createUnsavedChangesBoundary(draft)

    expect(boundary.hasChanges.value).toBe(false)

    draft.value.files.push({ id: 'two' })
    expect(boundary.hasChanges.value).toBe(true)

    boundary.markSaved()
    expect(boundary.hasChanges.value).toBe(false)

    draft.value.title = 'Updated after save'
    expect(boundary.hasChanges.value).toBe(true)
  })

  it('allows clean navigation without asking for confirmation', () => {
    const confirmLeave = vi.fn(() => false)
    const boundary = createUnsavedChangesBoundary(
      ref({ title: 'Initial' }),
      confirmLeave,
    )

    expect(boundary.canLeave()).toBe(true)
    expect(confirmLeave).not.toHaveBeenCalled()
  })

  it('cancels or allows dirty navigation according to confirmation', () => {
    const draft = ref({ title: 'Initial' })
    const confirmLeave = vi.fn(() => false)
    const boundary = createUnsavedChangesBoundary(draft, confirmLeave)
    draft.value.title = 'Changed'

    expect(boundary.canLeave()).toBe(false)
    expect(confirmLeave).toHaveBeenCalledOnce()

    confirmLeave.mockReturnValue(true)
    expect(boundary.canLeave()).toBe(true)
    expect(confirmLeave).toHaveBeenCalledTimes(2)
  })

  it('only cancels beforeunload while the form is dirty', () => {
    const draft = ref({ title: 'Initial' })
    const boundary = createUnsavedChangesBoundary(draft)
    const cleanEvent = beforeUnloadEvent()

    boundary.beforeUnload(cleanEvent.event)
    expect(cleanEvent.wasPrevented()).toBe(false)

    draft.value.title = 'Changed'
    const dirtyEvent = beforeUnloadEvent()
    boundary.beforeUnload(dirtyEvent.event)
    expect(dirtyEvent.wasPrevented()).toBe(true)
    expect(dirtyEvent.event.returnValue).toBe(true)

    boundary.markSaved()
    const savedEvent = beforeUnloadEvent()
    boundary.beforeUnload(savedEvent.event)
    expect(savedEvent.wasPrevented()).toBe(false)
  })

  it('wires route and beforeunload guards to component lifecycle', () => {
    const addEventListener = vi.fn()
    const removeEventListener = vi.fn()
    const confirmLeave = vi.fn(() => false)
    vi.stubGlobal('addEventListener', addEventListener)
    vi.stubGlobal('removeEventListener', removeEventListener)
    vi.stubGlobal('confirm', confirmLeave)

    const draft = ref({ title: 'Initial' })
    const { markSaved } = useUnsavedChanges(draft)

    expect(lifecycle.routeGuards[0]?.()).toBe(true)
    expect(confirmLeave).not.toHaveBeenCalled()

    lifecycle.mounted[0]?.()
    const registeredHandler = addEventListener.mock.calls[0]?.[1] as (
      event: BeforeUnloadEvent,
    ) => void
    expect(addEventListener).toHaveBeenCalledWith(
      'beforeunload',
      registeredHandler,
    )

    draft.value.title = 'Changed'
    expect(lifecycle.routeGuards[0]?.()).toBe(false)
    expect(confirmLeave).toHaveBeenCalledOnce()

    const dirtyEvent = beforeUnloadEvent()
    registeredHandler(dirtyEvent.event)
    expect(dirtyEvent.wasPrevented()).toBe(true)

    markSaved()
    expect(lifecycle.routeGuards[0]?.()).toBe(true)

    lifecycle.beforeUnmount[0]?.()
    expect(removeEventListener).toHaveBeenCalledWith(
      'beforeunload',
      registeredHandler,
    )
  })
})

describe('unsaved changes registry', () => {
  it('keeps independent baselines when one of two dirty drafts is saved', () => {
    const firstDraft = ref({ title: 'First' })
    const secondDraft = ref({ title: 'Second' })
    const registry = useUnsavedChangesRegistry()
    const first = registry.register('first', firstDraft)
    const second = registry.register('second', secondDraft)

    firstDraft.value.title = 'Changed first'
    secondDraft.value.title = 'Changed second'

    expect(first.hasChanges.value).toBe(true)
    expect(second.hasChanges.value).toBe(true)
    expect(registry.hasChanges.value).toBe(true)

    registry.markSaved('first')

    expect(first.hasChanges.value).toBe(false)
    expect(second.hasChanges.value).toBe(true)
    expect(registry.hasChanges.value).toBe(true)

    registry.markSaved('second')
    expect(registry.hasChanges.value).toBe(false)
  })

  it('installs one route guard and one beforeunload listener for all drafts', () => {
    const addEventListener = vi.fn()
    const removeEventListener = vi.fn()
    const confirmLeave = vi.fn(() => false)
    vi.stubGlobal('addEventListener', addEventListener)
    vi.stubGlobal('removeEventListener', removeEventListener)
    vi.stubGlobal('confirm', confirmLeave)

    const firstDraft = ref({ title: 'First' })
    const secondDraft = ref({ title: 'Second' })
    const registry = useUnsavedChangesRegistry()
    registry.register('first', firstDraft)
    registry.register('second', secondDraft)

    expect(lifecycle.routeGuards).toHaveLength(1)
    expect(lifecycle.mounted).toHaveLength(1)
    expect(lifecycle.beforeUnmount).toHaveLength(1)

    lifecycle.mounted[0]?.()
    expect(addEventListener).toHaveBeenCalledOnce()
    const registeredHandler = addEventListener.mock.calls[0]?.[1] as (
      event: BeforeUnloadEvent,
    ) => void

    firstDraft.value.title = 'Changed first'
    secondDraft.value.title = 'Changed second'

    expect(lifecycle.routeGuards[0]?.()).toBe(false)
    expect(confirmLeave).toHaveBeenCalledOnce()

    const dirtyEvent = beforeUnloadEvent()
    registeredHandler(dirtyEvent.event)
    expect(dirtyEvent.wasPrevented()).toBe(true)

    lifecycle.beforeUnmount[0]?.()
    expect(removeEventListener).toHaveBeenCalledOnce()
    expect(removeEventListener).toHaveBeenCalledWith(
      'beforeunload',
      registeredHandler,
    )
  })

  it('supports keyed and aggregate discard checks without prompting per draft', () => {
    const confirmLeave = vi.fn(() => false)
    vi.stubGlobal('confirm', confirmLeave)

    const firstDraft = ref({ title: 'First' })
    const secondDraft = ref({ title: 'Second' })
    const registry = useUnsavedChangesRegistry()
    registry.register('first', firstDraft)
    registry.register('second', secondDraft)

    expect(registry.canDiscard()).toBe(true)
    expect(registry.canDiscard('first')).toBe(true)
    expect(confirmLeave).not.toHaveBeenCalled()

    firstDraft.value.title = 'Changed first'
    secondDraft.value.title = 'Changed second'

    expect(registry.canDiscard('first')).toBe(false)
    expect(confirmLeave).toHaveBeenCalledOnce()

    expect(registry.canDiscard()).toBe(false)
    expect(confirmLeave).toHaveBeenCalledTimes(2)
  })

  it('stays dirty after a failed save until the caller marks it saved', async () => {
    const draft = ref({ title: 'Initial' })
    const registry = useUnsavedChangesRegistry()
    registry.register('editor', draft)

    async function save(succeeds: boolean): Promise<void> {
      await Promise.resolve()
      if (succeeds) {
        registry.markSaved('editor')
      }
    }

    draft.value.title = 'Changed'
    await save(false)
    expect(registry.hasChanges.value).toBe(true)

    await save(true)
    expect(registry.hasChanges.value).toBe(false)
  })

  it('registers and unregisters child drafts through the provided registry', () => {
    vi.stubGlobal(
      'confirm',
      vi.fn(() => false),
    )

    const registry = provideUnsavedChangesRegistry()
    const draft = ref({ heading: 'Welcome' })
    const child = useRegisteredUnsavedChanges('landing.appearance', draft)

    draft.value.heading = 'New welcome'
    expect(child.hasChanges.value).toBe(true)
    expect(registry.hasChanges.value).toBe(true)
    expect(child.canDiscard()).toBe(false)

    const childUnmount = lifecycle.beforeUnmount.at(-1)
    childUnmount?.()
    expect(registry.hasChanges.value).toBe(false)

    expect(() =>
      useRegisteredUnsavedChanges('landing.appearance', draft),
    ).not.toThrow()
  })
})
