<script setup lang="ts">
import { useRegisteredUnsavedChanges } from '@dosvit/admin-forms/unsaved-changes'
import type { LandingAdminUsefulLink } from '@dosvit/contracts/landing'
import { computed, reactive, ref, watch } from 'vue'

import { useLandingClient } from '../../use-landing-client'

const props = defineProps<{
  usefulLinks: readonly LandingAdminUsefulLink[]
}>()
const emit = defineEmits<{ saved: [] }>()
const client = useLandingClient()
const rows = ref<LandingAdminUsefulLink[]>([])
const busyId = ref<string | null>(null)
const actionError = ref<string | null>(null)
const createForm = reactive({
  title: '',
  url: '',
  isActive: true,
})
type UsefulLinkDraft = Pick<LandingAdminUsefulLink, 'title' | 'url'>
const savedRows = ref<Record<string, UsefulLinkDraft>>({})

const usefulLinkDraft = (
  usefulLink: LandingAdminUsefulLink,
): UsefulLinkDraft => ({
  title: usefulLink.title,
  url: usefulLink.url,
})
const isUsefulLinkDirty = (usefulLink: LandingAdminUsefulLink): boolean => {
  const saved = savedRows.value[usefulLink.id]
  return (
    !saved || saved.title !== usefulLink.title || saved.url !== usefulLink.url
  )
}
const dirtyUsefulLinkIds = computed(() =>
  rows.value
    .filter(isUsefulLinkDirty)
    .map((usefulLink) => usefulLink.id)
    .sort(),
)
const rowsDraft = useRegisteredUnsavedChanges(
  'landing-useful-links-rows',
  dirtyUsefulLinkIds,
)
const createDraft = useRegisteredUnsavedChanges(
  'landing-useful-links-create',
  createForm,
)

const syncUsefulLinks = (
  usefulLinks: readonly LandingAdminUsefulLink[],
): void => {
  const dirtyIds = new Set(dirtyUsefulLinkIds.value)
  const currentById = new Map(
    rows.value.map((usefulLink) => [usefulLink.id, usefulLink]),
  )
  const nextSaved: Record<string, UsefulLinkDraft> = {}

  rows.value = usefulLinks.map((usefulLink) => {
    nextSaved[usefulLink.id] = usefulLinkDraft(usefulLink)
    const current = currentById.get(usefulLink.id)
    return current && dirtyIds.has(usefulLink.id)
      ? {
          ...usefulLink,
          title: current.title,
          url: current.url,
        }
      : { ...usefulLink }
  })
  savedRows.value = nextSaved
  if (!rowsDraft.hasChanges.value) {
    rowsDraft.markSaved()
  }
}

const acceptServerUsefulLink = (
  usefulLink: LandingAdminUsefulLink,
  preserveDraft: boolean,
): void => {
  const index = rows.value.findIndex((row) => row.id === usefulLink.id)
  const current = rows.value[index]
  savedRows.value = {
    ...savedRows.value,
    [usefulLink.id]: usefulLinkDraft(usefulLink),
  }
  if (index >= 0) {
    rows.value[index] =
      preserveDraft && current && isUsefulLinkDirty(current)
        ? {
            ...usefulLink,
            title: current.title,
            url: current.url,
          }
        : { ...usefulLink }
  }
  if (!rowsDraft.hasChanges.value) {
    rowsDraft.markSaved()
  }
}

watch(() => props.usefulLinks, syncUsefulLinks, { immediate: true, deep: true })

const errorMessage = (cause: unknown): string =>
  cause instanceof Error ? cause.message : 'Не вдалося виконати дію.'

const createUsefulLink = async (): Promise<void> => {
  busyId.value = 'create'
  actionError.value = null
  try {
    await client.admin.usefulLinks.create({ ...createForm })
    Object.assign(createForm, {
      title: '',
      url: '',
      isActive: true,
    })
    createDraft.markSaved()
    emit('saved')
  } catch (cause) {
    actionError.value = errorMessage(cause)
  } finally {
    busyId.value = null
  }
}

const saveUsefulLink = async (
  usefulLink: LandingAdminUsefulLink,
): Promise<void> => {
  busyId.value = usefulLink.id
  actionError.value = null
  try {
    const saved = await client.admin.usefulLinks.update({
      id: usefulLink.id,
      title: usefulLink.title,
      url: usefulLink.url,
    })
    acceptServerUsefulLink(saved, false)
    emit('saved')
  } catch (cause) {
    actionError.value = errorMessage(cause)
  } finally {
    busyId.value = null
  }
}

const toggleUsefulLink = async (
  usefulLink: LandingAdminUsefulLink,
): Promise<void> => {
  busyId.value = usefulLink.id
  actionError.value = null
  try {
    const saved = await client.admin.usefulLinks.setActive({
      id: usefulLink.id,
      isActive: !usefulLink.isActive,
    })
    acceptServerUsefulLink(saved, true)
    emit('saved')
  } catch (cause) {
    actionError.value = errorMessage(cause)
  } finally {
    busyId.value = null
  }
}

const removeUsefulLink = async (
  usefulLink: LandingAdminUsefulLink,
): Promise<void> => {
  if (!globalThis.confirm(`Видалити посилання «${usefulLink.title}»?`)) {
    return
  }
  busyId.value = usefulLink.id
  actionError.value = null
  try {
    await client.admin.usefulLinks.remove({ id: usefulLink.id })
    rows.value = rows.value.filter((row) => row.id !== usefulLink.id)
    const nextSaved = { ...savedRows.value }
    delete nextSaved[usefulLink.id]
    savedRows.value = nextSaved
    if (!rowsDraft.hasChanges.value) {
      rowsDraft.markSaved()
    }
    emit('saved')
  } catch (cause) {
    actionError.value = errorMessage(cause)
  } finally {
    busyId.value = null
  }
}

const moveUsefulLink = async (
  index: number,
  direction: -1 | 1,
): Promise<void> => {
  const destination = index + direction
  if (destination < 0 || destination >= rows.value.length) {
    return
  }
  const reordered = [...rows.value]
  const previous = [...rows.value]
  const [usefulLink] = reordered.splice(index, 1)
  if (!usefulLink) {
    return
  }
  reordered.splice(destination, 0, usefulLink)
  rows.value = reordered
  busyId.value = 'reorder'
  actionError.value = null
  try {
    const saved = await client.admin.usefulLinks.reorder({
      orderedIds: reordered.map((item) => item.id),
    })
    syncUsefulLinks(saved)
    emit('saved')
  } catch (cause) {
    actionError.value = errorMessage(cause)
    rows.value = previous
  } finally {
    busyId.value = null
  }
}
</script>

<template>
  <section class="landing-admin-card">
    <header>
      <div>
        <p>Контент</p>
        <h2>Корисні посилання</h2>
      </div>
      <strong>{{ rows.length }}</strong>
    </header>
    <p v-if="actionError" class="landing-admin-alert" role="alert">
      {{ actionError }}
    </p>

    <ol>
      <li
        v-for="(usefulLink, index) in rows"
        :key="usefulLink.id"
        :class="{ 'is-inactive': !usefulLink.isActive }"
      >
        <div class="landing-admin-order">
          <button
            type="button"
            aria-label="Перемістити вище"
            :disabled="index === 0 || busyId !== null"
            @click="moveUsefulLink(index, -1)"
          >
            <UIcon name="i-lucide-arrow-up" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Перемістити нижче"
            :disabled="index === rows.length - 1 || busyId !== null"
            @click="moveUsefulLink(index, 1)"
          >
            <UIcon name="i-lucide-arrow-down" aria-hidden="true" />
          </button>
        </div>
        <div class="landing-admin-fields">
          <label>
            <span>Назва</span>
            <input v-model="usefulLink.title" maxlength="100" />
          </label>
          <label>
            <span>URL</span>
            <input
              v-model="usefulLink.url"
              type="url"
              maxlength="2048"
            />
          </label>
        </div>
        <div class="landing-admin-actions">
          <em>{{ usefulLink.isActive ? 'Активне' : 'Неактивне' }}</em>
          <button
            type="button"
            :disabled="busyId !== null"
            @click="saveUsefulLink(usefulLink)"
          >
            Зберегти
          </button>
          <button
            type="button"
            class="is-secondary"
            :disabled="busyId !== null"
            @click="toggleUsefulLink(usefulLink)"
          >
            {{ usefulLink.isActive ? 'Вимкнути' : 'Увімкнути' }}
          </button>
          <button
            type="button"
            class="is-danger"
            :disabled="busyId !== null"
            @click="removeUsefulLink(usefulLink)"
          >
            Видалити
          </button>
        </div>
      </li>
    </ol>

    <form class="landing-admin-create" @submit.prevent="createUsefulLink">
      <h3>Нове посилання</h3>
      <label>
        <span>Назва українською</span>
        <input v-model="createForm.title" required maxlength="100" />
      </label>
      <label>
        <span>Абсолютний HTTP(S) URL</span>
        <input
          v-model="createForm.url"
          required
          type="url"
          maxlength="2048"
        />
      </label>
      <label class="is-check">
        <input v-model="createForm.isActive" type="checkbox" />
        <span>Одразу показувати</span>
      </label>
      <button type="submit" :disabled="busyId !== null">
        Додати посилання
      </button>
    </form>
  </section>
</template>

<style scoped>
.landing-admin-card {
  display: grid;
  gap: var(--dv-space-5);
  padding: var(--dv-space-6);
  border: var(--dv-border-width) solid var(--dv-border);
  background: var(--dv-surface);
}

header {
  display: flex;
  align-items: end;
  justify-content: space-between;
}

header p,
header h2 {
  margin: 0;
}

header p {
  margin-bottom: var(--dv-space-1);
  color: var(--dv-accent);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.landing-admin-alert {
  padding: var(--dv-space-3) var(--dv-space-4);
  margin: 0;
  border-left: 4px solid var(--dv-accent);
  color: var(--dv-text);
  background: var(--dv-accent-soft);
}

ol {
  padding: 0;
  margin: 0;
  list-style: none;
  border-top: var(--dv-border-width) solid var(--dv-border);
}

li {
  display: grid;
  grid-template-columns: auto minmax(260px, 1fr) auto;
  gap: var(--dv-space-4);
  align-items: center;
  padding: var(--dv-space-4) 0;
  border-bottom: var(--dv-border-width) solid var(--dv-border);
}

li.is-inactive {
  padding-inline: var(--dv-space-3);
  background: var(--dv-surface-sunken);
  box-shadow: inset 3px 0 var(--dv-text-muted);
}

.landing-admin-fields {
  display: grid;
  grid-template-columns: minmax(180px, 0.7fr) minmax(240px, 1.3fr);
  gap: var(--dv-space-2);
}

label {
  display: grid;
  gap: var(--dv-space-1);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
}

input {
  min-width: 0;
  padding: var(--dv-space-2) var(--dv-space-2);
  border: var(--dv-border-width) solid var(--dv-border);
}

button {
  padding: var(--dv-space-2) var(--dv-space-3);
  border: var(--dv-border-width) solid var(--dv-accent);
  color: var(--dv-accent-contrast);
  font-weight: var(--dv-weight-bold);
  background: var(--dv-accent);
  cursor: pointer;
}

button.is-secondary,
.landing-admin-order button {
  color: var(--dv-text);
  background: transparent;
}

button.is-danger {
  border-color: var(--dv-danger);
  color: var(--dv-danger);
  background: transparent;
}

button:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.landing-admin-order,
.landing-admin-actions {
  display: flex;
  gap: var(--dv-space-1);
}

.landing-admin-order {
  flex-direction: column;
}

.landing-admin-actions {
  flex-wrap: wrap;
  justify-content: end;
}

.landing-admin-actions em {
  flex-basis: 100%;
  color: var(--dv-text-muted);
  font-size: var(--dv-text-2xs);
  font-style: normal;
  text-align: right;
}

.landing-admin-create {
  display: grid;
  grid-template-columns: minmax(180px, 0.7fr) minmax(240px, 1.3fr) auto auto;
  gap: var(--dv-space-2);
  align-items: end;
  padding: var(--dv-space-4);
  background: var(--dv-surface-sunken);
}

.landing-admin-create h3 {
  grid-column: 1 / -1;
  margin: 0;
}

.landing-admin-create .is-check {
  display: flex;
  gap: var(--dv-space-2);
  align-items: center;
}

@media (max-width: 980px) {
  li,
  .landing-admin-create,
  .landing-admin-fields {
    grid-template-columns: 1fr;
  }

  .landing-admin-create h3 {
    grid-column: auto;
  }

  .landing-admin-order {
    flex-direction: row;
  }

  .landing-admin-actions {
    justify-content: start;
  }
}
</style>
