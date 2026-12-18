<script setup lang="ts">
import { useRegisteredUnsavedChanges } from '@dosvit/admin-forms/unsaved-changes'
import type { LandingAdminPartner } from '@dosvit/contracts/landing'
import { computed, reactive, ref, watch } from 'vue'

import { useLandingClient } from '../../use-landing-client'

const props = defineProps<{
  partners: readonly LandingAdminPartner[]
}>()
const emit = defineEmits<{ saved: [] }>()
const client = useLandingClient()
const rows = ref<LandingAdminPartner[]>([])
const busyId = ref<string | null>(null)
const uploadingId = ref<string | null>(null)
const actionError = ref<string | null>(null)
const uploadedLogoNames = reactive<Record<string, string>>({})
const createForm = reactive({
  logoObjectId: '',
  label: '',
  url: '',
  isActive: true,
})
type PartnerDraft = {
  logoObjectId: string
  label: string
  url: string
}
const savedRows = ref<Record<string, PartnerDraft>>({})

const partnerDraft = (partner: LandingAdminPartner): PartnerDraft => ({
  logoObjectId: partner.logo.id,
  label: partner.label,
  url: partner.url,
})
const isPartnerDirty = (partner: LandingAdminPartner): boolean => {
  const saved = savedRows.value[partner.id]
  return (
    !saved ||
    saved.logoObjectId !== partner.logo.id ||
    saved.label !== partner.label ||
    saved.url !== partner.url
  )
}
const dirtyPartnerIds = computed(() =>
  rows.value
    .filter(isPartnerDirty)
    .map((partner) => partner.id)
    .sort(),
)
const rowsDraft = useRegisteredUnsavedChanges(
  'landing-partners-rows',
  dirtyPartnerIds,
)
const createDraft = useRegisteredUnsavedChanges(
  'landing-partners-create',
  createForm,
)

const clonePartner = (partner: LandingAdminPartner): LandingAdminPartner => ({
  ...partner,
  logo: { ...partner.logo },
})

const mergePartnerDraft = (
  partner: LandingAdminPartner,
  draft: LandingAdminPartner,
): LandingAdminPartner => ({
  ...partner,
  label: draft.label,
  url: draft.url,
  logo: {
    ...partner.logo,
    id: draft.logo.id,
  },
})

const syncPartners = (partners: readonly LandingAdminPartner[]): void => {
  const dirtyIds = new Set(dirtyPartnerIds.value)
  const currentById = new Map(
    rows.value.map((partner) => [partner.id, partner]),
  )
  const nextSaved: Record<string, PartnerDraft> = {}

  rows.value = partners.map((partner) => {
    nextSaved[partner.id] = partnerDraft(partner)
    const current = currentById.get(partner.id)
    return current && dirtyIds.has(partner.id)
      ? mergePartnerDraft(partner, current)
      : clonePartner(partner)
  })
  savedRows.value = nextSaved
  if (!rowsDraft.hasChanges.value) {
    rowsDraft.markSaved()
  }
}

const acceptServerPartner = (
  partner: LandingAdminPartner,
  preserveDraft: boolean,
): void => {
  const index = rows.value.findIndex((row) => row.id === partner.id)
  const current = rows.value[index]
  savedRows.value = {
    ...savedRows.value,
    [partner.id]: partnerDraft(partner),
  }
  if (index >= 0) {
    rows.value[index] =
      preserveDraft && current && isPartnerDirty(current)
        ? mergePartnerDraft(partner, current)
        : clonePartner(partner)
  }
  if (!rowsDraft.hasChanges.value) {
    rowsDraft.markSaved()
  }
}

watch(() => props.partners, syncPartners, { immediate: true, deep: true })

const errorMessage = (cause: unknown): string =>
  cause instanceof Error ? cause.message : 'Не вдалося виконати дію.'

const uploadLogo = async (
  event: Event,
  partner: LandingAdminPartner | null,
): Promise<void> => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  if (!file.type.startsWith('image/')) {
    actionError.value = 'Логотип має бути зображенням.'
    return
  }

  const target = partner?.id ?? 'create'
  uploadingId.value = target
  actionError.value = null
  try {
    const object = await client.uploadImage(file)
    if (!object.mediaType.startsWith('image/')) {
      throw new Error('Сховище повернуло файл, який не є зображенням.')
    }
    uploadedLogoNames[target] = object.originalName
    if (partner) {
      partner.logo.id = object.id
    } else {
      createForm.logoObjectId = object.id
    }
  } catch (cause) {
    actionError.value = errorMessage(cause)
  } finally {
    uploadingId.value = null
  }
}

const createPartner = async (): Promise<void> => {
  busyId.value = 'create'
  actionError.value = null
  try {
    await client.admin.partners.create({ ...createForm })
    Object.assign(createForm, {
      logoObjectId: '',
      label: '',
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

const savePartner = async (partner: LandingAdminPartner): Promise<void> => {
  busyId.value = partner.id
  actionError.value = null
  try {
    const saved = await client.admin.partners.update({
      id: partner.id,
      logoObjectId: partner.logo.id,
      label: partner.label,
      url: partner.url,
    })
    acceptServerPartner(saved, false)
    emit('saved')
  } catch (cause) {
    actionError.value = errorMessage(cause)
  } finally {
    busyId.value = null
  }
}

const togglePartner = async (partner: LandingAdminPartner): Promise<void> => {
  busyId.value = partner.id
  actionError.value = null
  try {
    const saved = await client.admin.partners.setActive({
      id: partner.id,
      isActive: !partner.isActive,
    })
    acceptServerPartner(saved, true)
    emit('saved')
  } catch (cause) {
    actionError.value = errorMessage(cause)
  } finally {
    busyId.value = null
  }
}

const removePartner = async (partner: LandingAdminPartner): Promise<void> => {
  if (!window.confirm(`Видалити партнера «${partner.label}»?`)) {
    return
  }
  busyId.value = partner.id
  actionError.value = null
  try {
    await client.admin.partners.remove({ id: partner.id })
    rows.value = rows.value.filter((row) => row.id !== partner.id)
    const nextSaved = { ...savedRows.value }
    delete nextSaved[partner.id]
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

const movePartner = async (index: number, direction: -1 | 1): Promise<void> => {
  const destination = index + direction
  if (destination < 0 || destination >= rows.value.length) {
    return
  }
  const reordered = [...rows.value]
  const previous = [...rows.value]
  const [partner] = reordered.splice(index, 1)
  if (!partner) {
    return
  }
  reordered.splice(destination, 0, partner)
  rows.value = reordered
  busyId.value = 'reorder'
  actionError.value = null
  try {
    const saved = await client.admin.partners.reorder({
      orderedIds: reordered.map((item) => item.id),
    })
    syncPartners(saved)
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
        <h2>Партнери</h2>
      </div>
      <strong>{{ rows.length }}</strong>
    </header>
    <p v-if="actionError" class="landing-admin-alert" role="alert">
      {{ actionError }}
    </p>

    <ol>
      <li
        v-for="(partner, index) in rows"
        :key="partner.id"
        :class="{ 'is-inactive': !partner.isActive }"
      >
        <div class="landing-admin-order">
          <button
            type="button"
            aria-label="Перемістити вище"
            :disabled="index === 0 || busyId !== null"
            @click="movePartner(index, -1)"
          >
            <UIcon name="i-lucide-arrow-up" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Перемістити нижче"
            :disabled="index === rows.length - 1 || busyId !== null"
            @click="movePartner(index, 1)"
          >
            <UIcon name="i-lucide-arrow-down" aria-hidden="true" />
          </button>
        </div>
        <img :src="partner.logo.imageUrl" :alt="partner.label" />
        <div class="landing-admin-fields">
          <label>
            <span>Назва</span>
            <input v-model="partner.label" maxlength="200" />
          </label>
          <label>
            <span>URL</span>
            <input v-model="partner.url" type="url" maxlength="2048" />
          </label>
          <label class="landing-admin-file-button">
            <span>{{ uploadingId === partner.id ? 'Завантажуємо…' : 'Замінити логотип' }}</span>
            <input type="file" accept="image/avif,image/gif,image/jpeg,image/png,image/webp" :disabled="busyId !== null || uploadingId !== null" @change="uploadLogo($event, partner)" />
          </label>
          <small v-if="uploadedLogoNames[partner.id]">Новий файл: {{ uploadedLogoNames[partner.id] }}</small>
        </div>
        <div class="landing-admin-actions">
          <em>{{ partner.isActive ? 'Активний' : 'Неактивний' }}</em>
          <button
            type="button"
            :disabled="busyId !== null"
            @click="savePartner(partner)"
          >
            Зберегти
          </button>
          <button
            type="button"
            class="is-secondary"
            :disabled="busyId !== null"
            @click="togglePartner(partner)"
          >
            {{ partner.isActive ? 'Вимкнути' : 'Увімкнути' }}
          </button>
          <button
            type="button"
            class="is-danger"
            :disabled="busyId !== null"
            @click="removePartner(partner)"
          >
            Видалити
          </button>
        </div>
      </li>
    </ol>

    <form class="landing-admin-create" @submit.prevent="createPartner">
      <h3>Новий партнер</h3>
      <label>
        <span>Назва українською</span>
        <input v-model="createForm.label" required maxlength="200" />
      </label>
      <label>
        <span>Абсолютний HTTP(S) URL</span>
        <input v-model="createForm.url" required type="url" maxlength="2048" />
      </label>
      <label class="landing-admin-file-button">
        <span>{{ uploadingId === 'create' ? 'Завантажуємо…' : createForm.logoObjectId ? 'Замінити логотип' : 'Завантажити логотип' }}</span>
        <input type="file" accept="image/avif,image/gif,image/jpeg,image/png,image/webp" :disabled="busyId !== null || uploadingId !== null" @change="uploadLogo($event, null)" />
        <small v-if="uploadedLogoNames.create">{{ uploadedLogoNames.create }}</small>
      </label>
      <label class="is-check">
        <input v-model="createForm.isActive" type="checkbox" />
        <span>Одразу показувати</span>
      </label>
      <button type="submit" :disabled="busyId !== null || uploadingId !== null || !createForm.logoObjectId">
        Додати партнера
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
  grid-template-columns: auto 110px minmax(240px, 1fr) auto;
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

li > img {
  width: 100px;
  height: 70px;
  object-fit: contain;
  background: var(--dv-surface-sunken);
}

.landing-admin-fields {
  display: grid;
  grid-template-columns: 0.8fr 1.2fr;
  gap: var(--dv-space-2);
}

.landing-admin-fields label:last-child {
  grid-column: 1 / -1;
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

.landing-admin-file-button {
  align-self: end;
  width: fit-content;
}

.landing-admin-file-button > span {
  padding: var(--dv-space-2) var(--dv-space-2);
  border: var(--dv-border-width) solid var(--dv-accent);
  color: var(--dv-accent-contrast);
  background: var(--dv-accent);
  cursor: pointer;
}

.landing-admin-file-button input {
  position: absolute;
  inline-size: 1px;
  block-size: 1px;
  opacity: 0;
}

.landing-admin-file-button small {
  max-width: 16rem;
  overflow-wrap: anywhere;
  color: var(--dv-text-muted);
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
  grid-template-columns: repeat(3, minmax(0, 1fr)) auto;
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

  .landing-admin-fields label:last-child,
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
