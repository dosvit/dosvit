<script setup lang="ts">
import { useRegisteredUnsavedChanges } from '@dosvit/admin-forms/unsaved-changes'
import type { LandingAdminInformer } from '@dosvit/contracts/landing'
import { computed, reactive, ref, watch } from 'vue'

import { useLandingClient } from '../../use-landing-client'

const props = defineProps<{
  informers: readonly LandingAdminInformer[]
}>()
const emit = defineEmits<{ saved: [] }>()
const client = useLandingClient()
const rows = ref<LandingAdminInformer[]>([])
const busyId = ref<string | null>(null)
const actionError = ref<string | null>(null)
const createForm = reactive({
  value: '',
  title: '',
  description: null as string | null,
})
type InformerDraft = Pick<
  LandingAdminInformer,
  'value' | 'title' | 'description'
>
const savedRows = ref<Record<string, InformerDraft>>({})

const informerDraft = (informer: LandingAdminInformer): InformerDraft => ({
  value: informer.value,
  title: informer.title,
  description: informer.description,
})
const isInformerDirty = (informer: LandingAdminInformer): boolean => {
  const saved = savedRows.value[informer.id]
  return (
    !saved ||
    saved.value !== informer.value ||
    saved.title !== informer.title ||
    saved.description !== informer.description
  )
}
const dirtyInformerIds = computed(() =>
  rows.value
    .filter(isInformerDirty)
    .map((informer) => informer.id)
    .sort(),
)
const rowsDraft = useRegisteredUnsavedChanges(
  'landing-informers-rows',
  dirtyInformerIds,
)
const createDraft = useRegisteredUnsavedChanges(
  'landing-informers-create',
  createForm,
)

const syncInformers = (informers: readonly LandingAdminInformer[]): void => {
  const dirtyIds = new Set(dirtyInformerIds.value)
  const currentById = new Map(
    rows.value.map((informer) => [informer.id, informer]),
  )
  const nextSaved: Record<string, InformerDraft> = {}

  rows.value = informers.map((informer) => {
    nextSaved[informer.id] = informerDraft(informer)
    const current = currentById.get(informer.id)
    return current && dirtyIds.has(informer.id)
      ? { ...informer, ...informerDraft(current) }
      : { ...informer }
  })
  savedRows.value = nextSaved
  if (!rowsDraft.hasChanges.value) {
    rowsDraft.markSaved()
  }
}

const acceptSavedInformer = (informer: LandingAdminInformer): void => {
  const index = rows.value.findIndex((row) => row.id === informer.id)
  if (index >= 0) {
    rows.value[index] = { ...informer }
  }
  savedRows.value = {
    ...savedRows.value,
    [informer.id]: informerDraft(informer),
  }
  if (!rowsDraft.hasChanges.value) {
    rowsDraft.markSaved()
  }
}

watch(() => props.informers, syncInformers, { immediate: true, deep: true })

const errorMessage = (cause: unknown): string =>
  cause instanceof Error ? cause.message : 'Не вдалося виконати дію.'

const nullableDescription = (value: string | null): string | null => {
  const normalized = value?.trim() ?? ''
  return normalized || null
}

const createInformer = async (): Promise<void> => {
  busyId.value = 'create'
  actionError.value = null
  try {
    await client.admin.informers.create({
      ...createForm,
      description: nullableDescription(createForm.description),
    })
    Object.assign(createForm, { value: '', title: '', description: null })
    createDraft.markSaved()
    emit('saved')
  } catch (cause) {
    actionError.value = errorMessage(cause)
  } finally {
    busyId.value = null
  }
}

const saveInformer = async (informer: LandingAdminInformer): Promise<void> => {
  busyId.value = informer.id
  actionError.value = null
  try {
    const saved = await client.admin.informers.update({
      id: informer.id,
      value: informer.value,
      title: informer.title,
      description: nullableDescription(informer.description),
    })
    acceptSavedInformer(saved)
    emit('saved')
  } catch (cause) {
    actionError.value = errorMessage(cause)
  } finally {
    busyId.value = null
  }
}

const removeInformer = async (
  informer: LandingAdminInformer,
): Promise<void> => {
  if (!window.confirm(`Видалити інформер «${informer.title}»?`)) {
    return
  }
  busyId.value = informer.id
  actionError.value = null
  try {
    await client.admin.informers.remove({ id: informer.id })
    rows.value = rows.value.filter((row) => row.id !== informer.id)
    const nextSaved = { ...savedRows.value }
    delete nextSaved[informer.id]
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

const moveInformer = async (
  index: number,
  direction: -1 | 1,
): Promise<void> => {
  const destination = index + direction
  if (destination < 0 || destination >= rows.value.length) {
    return
  }
  const reordered = [...rows.value]
  const previous = [...rows.value]
  const [item] = reordered.splice(index, 1)
  if (!item) {
    return
  }
  reordered.splice(destination, 0, item)
  rows.value = reordered
  busyId.value = 'reorder'
  actionError.value = null
  try {
    const saved = await client.admin.informers.reorder({
      orderedIds: reordered.map((informer) => informer.id),
    })
    syncInformers(saved)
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
        <h2>Інформери</h2>
      </div>
      <strong>{{ rows.length }} / 6</strong>
    </header>
    <p
      v-if="rows.length > 0 && rows.length < 2"
      class="landing-admin-hint"
    >
      Публічний блок приховано, доки немає щонайменше двох інформерів.
    </p>
    <p v-if="actionError" class="landing-admin-alert" role="alert">
      {{ actionError }}
    </p>

    <ol>
      <li v-for="(informer, index) in rows" :key="informer.id">
        <div class="landing-admin-order">
          <button
            type="button"
            aria-label="Перемістити вище"
            :disabled="index === 0 || busyId !== null"
            @click="moveInformer(index, -1)"
          >
            <UIcon name="i-lucide-arrow-up" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Перемістити нижче"
            :disabled="index === rows.length - 1 || busyId !== null"
            @click="moveInformer(index, 1)"
          >
            <UIcon name="i-lucide-arrow-down" aria-hidden="true" />
          </button>
        </div>
        <label>
          <span>Значення</span>
          <input v-model="informer.value" maxlength="6" />
        </label>
        <label>
          <span>Назва</span>
          <input v-model="informer.title" maxlength="70" />
        </label>
        <label>
          <span>Опис</span>
          <input v-model="informer.description" maxlength="90" />
        </label>
        <div class="landing-admin-actions">
          <button
            type="button"
            :disabled="busyId !== null"
            @click="saveInformer(informer)"
          >
            Зберегти
          </button>
          <button
            type="button"
            class="is-danger"
            :disabled="busyId !== null"
            @click="removeInformer(informer)"
          >
            Видалити
          </button>
        </div>
      </li>
    </ol>

    <form class="landing-admin-create" @submit.prevent="createInformer">
      <h3>Новий інформер</h3>
      <label>
        <span>Значення</span>
        <input v-model="createForm.value" required maxlength="6" />
      </label>
      <label>
        <span>Назва</span>
        <input v-model="createForm.title" required maxlength="70" />
      </label>
      <label>
        <span>Опис</span>
        <input v-model="createForm.description" maxlength="90" />
      </label>
      <button
        type="submit"
        :disabled="rows.length >= 6 || busyId !== null"
      >
        Додати інформер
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

header strong {
  color: var(--dv-text-muted);
}

.landing-admin-hint,
.landing-admin-alert {
  padding: var(--dv-space-3) var(--dv-space-4);
  margin: 0;
  border-left: 4px solid var(--dv-warning);
  background: var(--dv-warning-soft);
}

.landing-admin-alert {
  border-color: var(--dv-accent);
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
  grid-template-columns: auto 100px minmax(180px, 1fr) minmax(180px, 1fr) auto;
  gap: var(--dv-space-2);
  align-items: end;
  padding: var(--dv-space-4) 0;
  border-bottom: var(--dv-border-width) solid var(--dv-border);
}

label {
  display: grid;
  gap: var(--dv-space-1);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
}

input {
  min-width: 0;
  padding: var(--dv-space-2);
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

.landing-admin-order button {
  padding: var(--dv-space-2) var(--dv-space-2);
  color: var(--dv-text);
  background: transparent;
}

.landing-admin-create {
  display: grid;
  grid-template-columns: 100px minmax(180px, 1fr) minmax(180px, 1fr) auto;
  gap: var(--dv-space-2);
  align-items: end;
  padding: var(--dv-space-4);
  background: var(--dv-surface-sunken);
}

.landing-admin-create h3 {
  grid-column: 1 / -1;
  margin: 0;
}

@media (max-width: 900px) {
  li,
  .landing-admin-create {
    grid-template-columns: 1fr;
  }
}
</style>
