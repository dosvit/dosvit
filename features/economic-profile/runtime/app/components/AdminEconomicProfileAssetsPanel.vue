<script setup lang="ts">
import { useRegisteredUnsavedChanges } from '@dosvit/admin-forms/unsaved-changes'
import {
  type EconomicProfileAdminSection,
  type EconomicProfileAsset,
  economicProfileAssetAttachInputSchema,
} from '@dosvit/contracts/economic-profile'
import { computed, reactive, ref, watch } from 'vue'

import { useEconomicProfileClient } from '../../use-economic-profile-client'

const props = defineProps<{
  readonly section: EconomicProfileAdminSection
}>()
const emit = defineEmits<{
  updated: [section: EconomicProfileAdminSection]
}>()

const client = useEconomicProfileClient()
const busyId = ref<string | null>(null)
const uploading = ref(false)
const uploadedName = ref('')
const error = ref('')
const attachForm = reactive({
  objectId: '',
  itemKey: 'root',
  role: '',
  alt: '',
  caption: '',
})
const metadata = reactive<Record<string, { alt: string; caption: string }>>({})
type AssetMetadataDraft = { alt: string; caption: string }
const savedMetadata = ref<Record<string, AssetMetadataDraft>>({})

const roleOptions = computed(() => {
  switch (props.section.key) {
    case 'description':
      return [
        { value: 'timeline-image', label: 'Зображення таймлайну' },
      ] as const
    case 'strategy':
      return [
        { value: 'strategy-document', label: 'Стратегія розвитку' },
        {
          value: 'local-economic-development-document',
          label: 'Місцевий економічний розвиток',
        },
        {
          value: 'service-improvement-document',
          label: 'Поліпшення послуг',
        },
      ] as const
    case 'land-resources':
      return [
        { value: 'free-land-document', label: 'Перелік вільних земель' },
      ] as const
    default:
      return []
  }
})

const selectedRole = computed(
  () =>
    roleOptions.value.find((role) => role.value === attachForm.role) ?? null,
)
const selectedRoleUsesRoot = computed(
  () =>
    selectedRole.value !== null &&
    [
      'strategy-document',
      'local-economic-development-document',
      'service-improvement-document',
      'free-land-document',
    ].includes(selectedRole.value.value),
)
const selectedRoleIsSingle = computed(
  () =>
    selectedRole.value !== null &&
    selectedRole.value.value !== 'timeline-image',
)
const acceptedFileTypes = computed(() =>
  selectedRole.value?.value === 'timeline-image'
    ? 'image/avif,image/gif,image/jpeg,image/png,image/webp'
    : '.pdf,.doc,.docx,.odt',
)
const itemOptions = computed(() => {
  switch (selectedRole.value?.value) {
    case 'timeline-image':
      return props.section.key === 'description'
        ? props.section.payload.timeline.map((item) => ({
            value: item.id,
            label: item.dateText,
          }))
        : []
    default:
      return []
  }
})

watch(
  roleOptions,
  (roles) => {
    if (!roles.some((role) => role.value === attachForm.role)) {
      attachForm.role = roles[0]?.value ?? ''
    }
  },
  { immediate: true },
)
watch(
  [selectedRoleUsesRoot, itemOptions],
  ([usesRoot, items]) => {
    attachForm.itemKey = usesRoot ? 'root' : (items[0]?.value ?? '')
  },
  { immediate: true },
)
const dirtyAssetIds = computed(() =>
  Object.entries(metadata)
    .filter(([assetId, values]) => {
      const saved = savedMetadata.value[assetId]
      return (
        !saved || saved.alt !== values.alt || saved.caption !== values.caption
      )
    })
    .map(([assetId]) => assetId)
    .sort(),
)
const metadataDraft = useRegisteredUnsavedChanges(
  'economic-profile-asset-metadata',
  dirtyAssetIds,
)
const attachDraft = useRegisteredUnsavedChanges(
  'economic-profile-asset-attachment',
  attachForm,
)

const syncAssetMetadata = (assets: readonly EconomicProfileAsset[]): void => {
  const dirtyIds = new Set(dirtyAssetIds.value)
  const nextMetadata: Record<string, AssetMetadataDraft> = {}
  const nextSaved: Record<string, AssetMetadataDraft> = {}
  for (const asset of assets) {
    const saved = {
      alt: asset.alt ?? '',
      caption: asset.caption ?? '',
    }
    nextSaved[asset.id] = saved
    const current = metadata[asset.id]
    nextMetadata[asset.id] =
      dirtyIds.has(asset.id) && current
        ? { alt: current.alt, caption: current.caption }
        : { ...saved }
  }

  for (const assetId of Object.keys(metadata)) {
    delete metadata[assetId]
  }
  Object.assign(metadata, nextMetadata)
  savedMetadata.value = nextSaved
  if (!metadataDraft.hasChanges.value) {
    metadataDraft.markSaved()
  }
}

const acceptSavedMetadata = (
  assetId: string,
  values: AssetMetadataDraft,
): void => {
  savedMetadata.value = {
    ...savedMetadata.value,
    [assetId]: { ...values },
  }
  if (!metadataDraft.hasChanges.value) {
    metadataDraft.markSaved()
  }
}

watch(() => props.section.assets, syncAssetMetadata, {
  immediate: true,
  deep: true,
})

function nullable(value: string): string | null {
  const normalized = value.trim()
  return normalized ? normalized : null
}

function isPreservedAsset(asset: EconomicProfileAsset): boolean {
  return (
    asset.role === 'brother-city-image' ||
    asset.role === 'financial-source-logo'
  )
}

function updateMetadataDraft(
  assetId: string,
  field: 'alt' | 'caption',
  event: Event,
): void {
  const target = event.target
  if (
    !(
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement
    )
  ) {
    return
  }
  const current = metadata[assetId] ?? { alt: '', caption: '' }
  metadata[assetId] = {
    ...current,
    [field]: target.value,
  }
}

function message(cause: unknown): string {
  return cause instanceof Error
    ? cause.message
    : 'Операцію з файлом не виконано.'
}

async function upload(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return

  uploading.value = true
  error.value = ''
  try {
    const object = await client.uploadObject(file)
    attachForm.objectId = object.id
    uploadedName.value = object.originalName
  } catch {
    error.value = 'Файл не завантажено. Перевірте формат і розмір до 10 МБ.'
  } finally {
    uploading.value = false
  }
}

async function refreshSection(): Promise<void> {
  emit(
    'updated',
    await client.admin.getSection({
      key: props.section.key,
    }),
  )
}

async function attach(): Promise<void> {
  error.value = ''
  const parsed = economicProfileAssetAttachInputSchema.safeParse({
    sectionKey: props.section.key,
    itemKey: selectedRoleUsesRoot.value ? 'root' : attachForm.itemKey.trim(),
    role: attachForm.role,
    objectId: attachForm.objectId.trim(),
    position: selectedRoleIsSingle.value
      ? 0
      : props.section.assets.filter(
          (asset) =>
            asset.itemKey === attachForm.itemKey.trim() &&
            asset.role === attachForm.role,
        ).length,
    alt: nullable(attachForm.alt),
    caption: nullable(attachForm.caption),
    expectedRevision: props.section.revision,
  })
  if (!parsed.success) {
    error.value = 'Оберіть файл і елемент секції та перевірте метадані.'
    return
  }

  busyId.value = 'attach'
  try {
    await client.admin.assets.attach(parsed.data)
    Object.assign(attachForm, {
      objectId: '',
      itemKey: selectedRoleUsesRoot.value ? 'root' : '',
      alt: '',
      caption: '',
    })
    uploadedName.value = ''
    attachDraft.markSaved()
    await refreshSection()
  } catch (cause) {
    error.value = message(cause)
  } finally {
    busyId.value = null
  }
}

async function updateMetadata(asset: EconomicProfileAsset): Promise<void> {
  const values = metadata[asset.id]
  if (!values) {
    return
  }
  busyId.value = asset.id
  error.value = ''
  try {
    await client.admin.assets.updateMetadata({
      sectionKey: props.section.key,
      id: asset.id,
      alt: nullable(values.alt),
      caption: nullable(values.caption),
      expectedRevision: props.section.revision,
    })
    acceptSavedMetadata(asset.id, values)
    await refreshSection()
  } catch (cause) {
    error.value = message(cause)
  } finally {
    busyId.value = null
  }
}

async function remove(asset: EconomicProfileAsset): Promise<void> {
  if (
    !globalThis.confirm(
      `Від’єднати «${asset.object.originalName}»? Сам збережений об’єкт не буде видалено.`,
    )
  ) {
    return
  }
  busyId.value = asset.id
  error.value = ''
  try {
    await client.admin.assets.remove({
      sectionKey: props.section.key,
      id: asset.id,
      expectedRevision: props.section.revision,
    })
    await refreshSection()
  } catch (cause) {
    error.value = message(cause)
  } finally {
    busyId.value = null
  }
}

async function move(
  asset: EconomicProfileAsset,
  direction: -1 | 1,
): Promise<void> {
  const siblings = props.section.assets
    .filter(
      (candidate) =>
        candidate.itemKey === asset.itemKey && candidate.role === asset.role,
    )
    .sort((left, right) => left.position - right.position)
  const index = siblings.findIndex((candidate) => candidate.id === asset.id)
  const target = index + direction
  if (index < 0 || target < 0 || target >= siblings.length) {
    return
  }
  const orderedAssetIds = siblings.map((candidate) => candidate.id)
  const currentId = orderedAssetIds[index]
  const targetId = orderedAssetIds[target]
  if (!currentId || !targetId) {
    return
  }
  orderedAssetIds[index] = targetId
  orderedAssetIds[target] = currentId

  busyId.value = asset.id
  error.value = ''
  try {
    await client.admin.assets.reorder({
      sectionKey: props.section.key,
      itemKey: asset.itemKey,
      role: asset.role,
      orderedAssetIds,
      expectedRevision: props.section.revision,
    })
    await refreshSection()
  } catch (cause) {
    error.value = message(cause)
  } finally {
    busyId.value = null
  }
}
</script>

<template>
  <section class="asset-panel">
    <header>
      <p>Спільне сховище</p>
      <h2>Файли й зображення</h2>
      <span>{{ section.assets.length }}</span>
    </header>

    <p v-if="error" class="dv-notice is-danger" role="alert">{{ error }}</p>

    <ul v-if="section.assets.length">
      <li v-for="asset in section.assets" :key="asset.id">
        <div class="asset-panel__file">
          <strong>{{ asset.object.originalName }}</strong>
          <small>
            {{ asset.role }} · {{ asset.object.mediaType }} ·
            {{ Math.max(1, Math.round(asset.object.sizeBytes / 1024)) }} КБ
          </small>
        </div>
        <label>
          <span>Альтернативний текст</span>
          <input
            :value="metadata[asset.id]?.alt ?? ''"
            type="text"
            maxlength="500"
            :disabled="isPreservedAsset(asset)"
            @input="updateMetadataDraft(asset.id, 'alt', $event)"
          />
        </label>
        <label>
          <span>Підпис</span>
          <textarea
            :value="metadata[asset.id]?.caption ?? ''"
            rows="2"
            maxlength="1000"
            :disabled="isPreservedAsset(asset)"
            @input="updateMetadataDraft(asset.id, 'caption', $event)"
          />
        </label>
        <p v-if="isPreservedAsset(asset)" class="asset-panel__preserved">
          Імпортні приховані дані · лише читання
        </p>
        <div v-else class="dv-actions asset-panel__actions">
          <button
            type="button"
            :disabled="busyId !== null"
            aria-label="Перемістити файл вище"
            @click="move(asset, -1)"
          >
            <UIcon name="i-lucide-arrow-up" aria-hidden="true" />
          </button>
          <button
            type="button"
            :disabled="busyId !== null"
            aria-label="Перемістити файл нижче"
            @click="move(asset, 1)"
          >
            <UIcon name="i-lucide-arrow-down" aria-hidden="true" />
          </button>
          <button
            type="button"
            :disabled="busyId !== null"
            @click="updateMetadata(asset)"
          >
            Зберегти метадані
          </button>
          <button
            type="button"
            class="danger"
            :disabled="busyId !== null"
            @click="remove(asset)"
          >
            Від’єднати
          </button>
        </div>
      </li>
    </ul>
    <p v-else class="dv-empty">До секції ще не прив’язано файлів.</p>

    <form v-if="roleOptions.length" class="asset-panel__attach" @submit.prevent="attach">
      <h3>Додати файл</h3>
      <label>
        <span>Роль</span>
        <select v-model="attachForm.role">
          <option
            v-for="role in roleOptions"
            :key="role.value"
            :value="role.value"
          >
            {{ role.label }}
          </option>
        </select>
      </label>
      <label v-if="!selectedRoleUsesRoot">
        <span>Елемент секції</span>
        <select v-model="attachForm.itemKey" required>
          <option value="" disabled>Оберіть елемент</option>
          <option
            v-for="item in itemOptions"
            :key="item.value"
            :value="item.value"
          >
            {{ item.label }}
          </option>
        </select>
        <small v-if="itemOptions.length === 0">
          Спочатку додайте відповідний елемент у форму секції та збережіть її.
        </small>
      </label>
      <label class="asset-panel__file-picker">
        <span>{{ uploading ? 'Завантажуємо…' : uploadedName ? 'Замінити файл' : 'Обрати файл' }}</span>
        <input type="file" :accept="acceptedFileTypes" :disabled="busyId !== null || uploading" @change="upload" />
        <small v-if="uploadedName">{{ uploadedName }}</small>
      </label>
      <label>
        <span>Альтернативний текст</span>
        <input v-model="attachForm.alt" type="text" maxlength="500" />
      </label>
      <label>
        <span>Підпис</span>
        <textarea v-model="attachForm.caption" rows="2" maxlength="1000" />
      </label>
      <button
        type="submit"
        :disabled="
          busyId !== null ||
          uploading ||
          !attachForm.objectId ||
          (!selectedRoleUsesRoot && itemOptions.length === 0)
        "
      >
        {{ busyId === 'attach' ? 'Додаємо…' : 'Додати файл' }}
      </button>
    </form>
  </section>
</template>

<style scoped>
.asset-panel {
  overflow: hidden;
  border: var(--dv-border-width) solid var(--dv-border);
  background: var(--dv-surface);
}

.asset-panel > header {
  position: relative;
  padding: var(--dv-space-4) var(--dv-space-5);
  border-bottom: var(--dv-border-width) solid var(--dv-border);
  background: var(--dv-surface-sunken);
}

.asset-panel > header p,
.asset-panel > header h2 {
  margin: 0;
}

.asset-panel > header p {
  margin-bottom: var(--dv-space-1);
  color: var(--dv-text-muted);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.asset-panel > header h2 {
  font-size: var(--dv-text-md);
}

.asset-panel > header > span {
  position: absolute;
  top: var(--dv-space-4);
  right: var(--dv-space-4);
  color: var(--dv-accent);
  font-size: var(--dv-text-xl);
  font-weight: var(--dv-weight-bold);
}



.asset-panel ul {
  margin: 0;
  padding: 0;
  list-style: none;
}

.asset-panel li {
  display: grid;
  gap: var(--dv-space-3);
  padding: var(--dv-space-4);
}

.asset-panel li + li {
  border-top: var(--dv-border-width) solid var(--dv-border);
}

.asset-panel__file {
  display: grid;
  gap: var(--dv-space-1);
}

.asset-panel__file strong {
  overflow-wrap: anywhere;
  font-size: var(--dv-text-sm);
}

.asset-panel__file small {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-2xs);
}

.asset-panel label {
  display: grid;
  gap: var(--dv-space-1);
}

.asset-panel label > span {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
}

.asset-panel label > small {
  color: var(--dv-text);
  font-size: var(--dv-text-2xs);
  line-height: var(--dv-leading-snug);
}

.asset-panel input,
.asset-panel textarea,
.asset-panel select {
  width: 100%;
  padding: var(--dv-space-2) var(--dv-space-2);
  color: var(--dv-text);
  background: var(--dv-surface);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: var(--dv-radius-xs);
  font: inherit;
  font-size: var(--dv-text-xs);
}

.asset-panel__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--dv-space-1);
}

.asset-panel button {
  min-height: 34px;
  padding: var(--dv-space-2) var(--dv-space-2);
  color: var(--dv-text-inverse);
  background: var(--dv-surface-inverse);
  border: 0;
  border-radius: var(--dv-radius-xs);
  font: inherit;
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  cursor: pointer;
}

.asset-panel button.danger {
  color: var(--dv-text);
  background: var(--dv-accent-soft);
}

.asset-panel button:disabled {
  cursor: wait;
  opacity: 0.55;
}



.asset-panel__attach {
  display: grid;
  gap: var(--dv-space-3);
  padding: var(--dv-space-4);
  border-top: var(--dv-border-width) solid var(--dv-border);
  background: var(--dv-surface);
}

.asset-panel__attach h3 {
  margin: 0 0 var(--dv-space-1);
  font-size: var(--dv-text-sm);
}

.asset-panel .asset-panel__file-picker > span {
  width: fit-content;
  padding: var(--dv-space-2) var(--dv-space-2);
  color: var(--dv-text-inverse);
  background: var(--dv-surface-inverse);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  cursor: pointer;
}

.asset-panel .asset-panel__file-picker input {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  opacity: 0;
}

.asset-panel .asset-panel__file-picker small {
  overflow-wrap: anywhere;
  color: var(--dv-text-muted);
}
</style>
