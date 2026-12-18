<script setup lang="ts">
import type { GeocodingSuggestion } from '@dosvit/contracts/geocoding'
import {
  emptyInvestmentProjectDocument,
  type InvestmentProjectCreate,
  type InvestmentProjectStoredObject,
  investmentProjectCreateSchema,
} from '@dosvit/contracts/invest-projects'
import GeocodingAddressSearch from '@dosvit/geocoding-ui/vue'
import RichTextEditor from '@dosvit/rich-text/vue'
import { navigateTo, useAsyncData, useRoute, useRuntimeConfig } from 'nuxt/app'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'

import {
  applyInvestmentProjectAddressSuggestion,
  createEmptyInvestmentProject,
  formatInvestmentProjectAddress,
  investmentProjectDetailToDraft,
  isMappableInvestmentProjectCoordinate,
  moveInvestmentProjectGalleryItem,
} from '../../investment-projects-form'
import { useInvestmentProjectsClient } from '../../use-investment-projects-client'
import InvestmentProjectsMap from '../components/InvestmentProjectsMap.client.vue'

const route = useRoute()
const client = useInvestmentProjectsClient()
const mapTiles = useRuntimeConfig().public.dosvitMapTiles
const projectId =
  typeof route.params.projectId === 'string' ? route.params.projectId : null
const isCreating = projectId === null
const today = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Kyiv',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).format(new Date())

const { data: initial, error: loadError } = await useAsyncData(
  `investment-project-admin-form:${projectId ?? 'new'}`,
  async () => {
    const [categories, fundingSources, tags, project] = await Promise.all([
      client.admin.categories.list({ includeInactive: true }),
      client.admin.fundingSources.list({ includeInactive: true }),
      client.admin.tags.search({ q: '', limit: 100 }),
      projectId ? client.admin.get({ id: projectId }) : Promise.resolve(null),
    ])
    return { categories, fundingSources, tags, project }
  },
)

const draft = ref<InvestmentProjectCreate>(
  initial.value?.project
    ? investmentProjectDetailToDraft(initial.value.project)
    : createEmptyInvestmentProject(today),
)
if (isCreating) {
  draft.value.categoryId =
    initial.value?.categories.find((item) => item.isActive)?.id ?? ''
}
type UploadedObject = InvestmentProjectStoredObject & {
  readonly previewUrl: string | null
}
const uploadedObjects = ref<UploadedObject[]>(
  [
    ...(initial.value?.project?.cover ? [initial.value.project.cover] : []),
    ...(initial.value?.project?.galleryItems.map((item) => item.object) ?? []),
    ...(initial.value?.project?.documents.map((item) => item.object) ?? []),
  ].map((object) => ({ ...object, previewUrl: null })),
)
const localPreviewUrls = new Set<string>()
const validationMessages = ref<string[]>([])
const saveError = ref('')
const uploadError = ref('')
const saving = ref(false)
const uploading = ref(false)
const originalRevision = initial.value?.project?.revision ?? null
const isArchived = initial.value?.project?.lifecycle === 'archived'
const categoryOptions = computed(() =>
  (initial.value?.categories ?? []).map((item) => ({
    label: item.isActive ? item.name : `${item.name} · неактивна`,
    value: item.id,
  })),
)
const fundingOptions = computed(() => [
  { label: 'Без окремого джерела', value: 'none' },
  ...(initial.value?.fundingSources ?? []).map((item) => ({
    label: item.isActive ? item.name : `${item.name} · неактивне`,
    value: item.id,
  })),
])
const addressMarkers = computed(() =>
  draft.value.addresses.flatMap((address, index) => {
    if (
      address.latitude === null ||
      address.longitude === null ||
      !isMappableInvestmentProjectCoordinate(
        address.latitude,
        address.longitude,
      )
    ) {
      return []
    }
    return [
      {
        key: address.id ?? `new-address-${index}`,
        title: `Адреса ${index + 1}`,
        detail:
          formatInvestmentProjectAddress(address) || 'Координати без опису',
        latitude: address.latitude,
        longitude: address.longitude,
        color: '#de2329',
        href: null,
      },
    ]
  }),
)
const coverObject = computed(() =>
  uploadedObjects.value.find(
    (object) => object.id === draft.value.coverObjectId,
  ),
)

const snapshot = (): string => JSON.stringify(draft.value)
const savedSnapshot = ref(snapshot())
const hasChanges = computed(() => snapshot() !== savedSnapshot.value)

function nullableText(value: unknown): string | null {
  const normalized = String(value ?? '').trim()
  return normalized || null
}
function setFunding(value: unknown): void {
  draft.value.fundingSourceId = value === 'none' ? null : String(value ?? '')
}
function addAddress(): void {
  draft.value.addresses.push({
    position: draft.value.addresses.length * 10,
    postcode: null,
    country: 'Україна',
    countryCode: 'UA',
    city: null,
    territorialUnitId: null,
    region: null,
    district: null,
    street: null,
    building: null,
    apartment: null,
    latitude: null,
    longitude: null,
  })
}
function removeAddress(index: number): void {
  draft.value.addresses.splice(index, 1)
  draft.value.addresses.forEach((item, position) => {
    item.position = position * 10
  })
}
function setAddressText(
  index: number,
  field:
    | 'postcode'
    | 'country'
    | 'city'
    | 'region'
    | 'district'
    | 'street'
    | 'building'
    | 'apartment',
  value: unknown,
): void {
  const address = draft.value.addresses[index]
  if (address) address[field] = nullableText(value)
}
function setCoordinate(
  index: number,
  field: 'latitude' | 'longitude',
  value: unknown,
): void {
  const address = draft.value.addresses[index]
  if (!address) return
  const normalized = String(value ?? '').trim()
  address[field] = normalized === '' ? null : Number(normalized)
}
function selectAddressSuggestion(
  index: number,
  suggestion: GeocodingSuggestion,
): void {
  const address = draft.value.addresses[index]
  if (!address) return
  applyInvestmentProjectAddressSuggestion(address, suggestion)
}
const selectedAddressLabel = (index: number): string | null => {
  const address = draft.value.addresses[index]
  if (!address || address.latitude === null || address.longitude === null) {
    return null
  }
  return (
    formatInvestmentProjectAddress(address) || 'Координати адреси заповнено'
  )
}
function toggleTag(id: string, selected: boolean): void {
  draft.value.tagIds = selected
    ? [...new Set([...draft.value.tagIds, id])]
    : draft.value.tagIds.filter((value) => value !== id)
}
function enableKeySteps(enabled: boolean): void {
  draft.value.keySteps = enabled
    ? structuredClone(emptyInvestmentProjectDocument)
    : null
}
function rememberObject(
  object: {
    id: string
    originalName: string
    mediaType: string
    sizeBytes: number
  },
  previewUrl: string | null = null,
): UploadedObject {
  const previous = uploadedObjects.value.find((item) => item.id === object.id)
  if (previous?.previewUrl && previous.previewUrl !== previewUrl) {
    URL.revokeObjectURL(previous.previewUrl)
    localPreviewUrls.delete(previous.previewUrl)
  }
  const normalized = {
    ...object,
    downloadUrl: null,
    imageUrl: null,
    previewUrl,
  }
  uploadedObjects.value = [
    ...uploadedObjects.value.filter((item) => item.id !== normalized.id),
    normalized,
  ]
  return normalized
}
function selectedFile(event: Event): File | null {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0] ?? null
  input.value = ''
  return file
}
async function uploadCover(event: Event): Promise<void> {
  const file = selectedFile(event)
  if (!file) return
  uploading.value = true
  uploadError.value = ''
  try {
    const object = await client.uploadObject(file)
    const previewUrl = URL.createObjectURL(file)
    localPreviewUrls.add(previewUrl)
    rememberObject(object, previewUrl)
    draft.value.coverObjectId = object.id
  } catch {
    uploadError.value =
      'Не вдалося завантажити обкладинку. Перевірте формат і розмір файлу.'
  } finally {
    uploading.value = false
  }
}
async function uploadGallery(event: Event): Promise<void> {
  const file = selectedFile(event)
  if (!file) return
  uploading.value = true
  uploadError.value = ''
  try {
    const object = await client.uploadObject(file)
    const previewUrl = URL.createObjectURL(file)
    localPreviewUrls.add(previewUrl)
    rememberObject(object, previewUrl)
    draft.value.galleryItems.push({
      objectId: object.id,
      caption: null,
      position: draft.value.galleryItems.length * 10,
    })
  } catch {
    uploadError.value =
      'Не вдалося додати зображення. Перевірте формат і розмір файлу.'
  } finally {
    uploading.value = false
  }
}
async function uploadDocument(event: Event): Promise<void> {
  const file = selectedFile(event)
  if (!file) return
  uploading.value = true
  uploadError.value = ''
  try {
    const object = await client.uploadObject(file)
    rememberObject(object)
    draft.value.documents.push({
      objectId: object.id,
      title: file.name.slice(0, 300),
      position: draft.value.documents.length * 10,
    })
  } catch {
    uploadError.value =
      'Не вдалося додати документ. Перевірте формат і розмір файлу.'
  } finally {
    uploading.value = false
  }
}
const objectName = (id: string): string =>
  uploadedObjects.value.find((item) => item.id === id)?.originalName ?? id
const objectImage = (id: string): string | null => {
  const object = uploadedObjects.value.find((item) => item.id === id)
  return object?.previewUrl ?? object?.imageUrl ?? null
}
const removeGalleryItem = (index: number): void => {
  draft.value.galleryItems.splice(index, 1)
  draft.value.galleryItems.forEach((item, position) => {
    item.position = position * 10
  })
}
const moveGalleryItem = (index: number, direction: -1 | 1): void => {
  draft.value.galleryItems = moveInvestmentProjectGalleryItem(
    draft.value.galleryItems,
    index,
    direction,
  )
}
const releaseLocalPreviews = (): void => {
  for (const previewUrl of localPreviewUrls) URL.revokeObjectURL(previewUrl)
  localPreviewUrls.clear()
}

async function save(createAnother = false): Promise<void> {
  validationMessages.value = []
  saveError.value = ''
  const parsed = investmentProjectCreateSchema.safeParse(draft.value)
  if (!parsed.success) {
    validationMessages.value = parsed.error.issues.map(
      (issue) => `${issue.path.join('.') || 'form'}: ${issue.message}`,
    )
    return
  }
  saving.value = true
  try {
    const saved = isCreating
      ? await client.admin.create(parsed.data)
      : await client.admin.update({
          id: projectId,
          expectedRevision: originalRevision ?? 0,
          ...parsed.data,
        })
    if (createAnother && isCreating) {
      draft.value = createEmptyInvestmentProject(today)
      draft.value.categoryId =
        initial.value?.categories.find((item) => item.isActive)?.id ?? ''
      releaseLocalPreviews()
      uploadedObjects.value = []
      savedSnapshot.value = snapshot()
      globalThis.scrollTo?.({ top: 0, behavior: 'smooth' })
      return
    }
    draft.value = investmentProjectDetailToDraft(saved)
    savedSnapshot.value = snapshot()
    await navigateTo('/invest-projects')
  } catch {
    saveError.value =
      'Не вдалося зберегти. Перевірте slug, дати, довідники, вкладення або оновіть запис після конфлікту.'
  } finally {
    saving.value = false
  }
}

function beforeUnload(event: BeforeUnloadEvent): void {
  if (hasChanges.value) event.preventDefault()
}

onBeforeRouteLeave(
  () =>
    !hasChanges.value ||
    globalThis.confirm('Є незбережені зміни. Залишити сторінку?'),
)
onMounted(() => globalThis.addEventListener('beforeunload', beforeUnload))
onBeforeUnmount(() => {
  globalThis.removeEventListener('beforeunload', beforeUnload)
  releaseLocalPreviews()
})
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy invest-form">
    <header class="dv-page-header"><div class="dv-page-header__text"><p class="dv-page-header__eyebrow">Інвестиційні проєкти</p><h1 class="dv-page-header__title">{{ isCreating ? 'Новий проєкт' : 'Редагування проєкту' }}</h1><span class="dv-page-header__lead">Контент, терміни, фінанси, адреси та матеріали.</span></div><div class="dv-page-header__aside"><UButton to="/invest-projects" color="neutral" variant="ghost">До списку</UButton></div></header>
    <UAlert v-if="loadError" color="error" title="Проєкт не завантажено" description="Перевірте доступ або поверніться до списку." />
    <UAlert v-if="isArchived" color="warning" title="Проєкт в архіві" description="Відновіть його зі списку перед редагуванням." />
    <UAlert v-if="validationMessages.length" color="error" title="Перевірте форму" :description="validationMessages.join(' · ')" />
    <UAlert v-if="saveError" color="error" title="Зміни не збережено" :description="saveError" />
    <UAlert v-if="uploadError" color="error" title="Файл не завантажено" :description="uploadError" />

    <form v-if="!loadError" @submit.prevent="save(false)">
      <UCard><template #header><h2>Основне</h2></template><div class="form-grid"><UFormField label="Назва" required class="wide"><UInput v-model="draft.title" maxlength="100" /></UFormField><UFormField label="Slug" required><UInput v-model="draft.slug" maxlength="160" placeholder="latynskyi-slug" /></UFormField><UFormField label="Номер"><UInput :model-value="draft.projectNumber ?? ''" maxlength="20" @update:model-value="draft.projectNumber = nullableText($event)" /></UFormField><UFormField label="Короткий вступ" class="wide"><UTextarea :model-value="draft.introduction ?? ''" maxlength="100" autoresize @update:model-value="draft.introduction = nullableText($event)" /></UFormField><UFormField label="Категорія" required><USelect v-model="draft.categoryId" :items="categoryOptions" value-key="value" /></UFormField><UFormField label="Джерело фінансування"><USelect :model-value="draft.fundingSourceId ?? 'none'" :items="fundingOptions" value-key="value" @update:model-value="setFunding" /></UFormField></div></UCard>

      <UCard><template #header><h2>Опис</h2></template><UFormField label="Опис проєкту" required><RichTextEditor v-model="draft.description" /></UFormField><div class="key-steps-toggle"><UCheckbox :model-value="draft.keySteps !== null" label="Додати ключові кроки" @update:model-value="enableKeySteps(Boolean($event))" /></div><UFormField v-if="draft.keySteps" label="Ключові кроки"><RichTextEditor v-model="draft.keySteps" /></UFormField></UCard>

      <UCard><template #header><h2>Фінанси й терміни</h2></template><div class="form-grid"><UFormField label="Бюджет, ₴" required><UInput v-model="draft.budgetAmount" inputmode="numeric" /></UFormField><UFormField label="Прибутковість, %"><UInput v-model.number="draft.profitabilityPercent" type="number" min="0" /></UFormField><UFormField label="Окупність, місяців"><UInput v-model.number="draft.paybackMonths" type="number" min="0" /></UFormField><UFormField label="Автор"><UInput :model-value="draft.author ?? ''" maxlength="300" @update:model-value="draft.author = nullableText($event)" /></UFormField><UFormField label="Дата створення" required><UInput v-model="draft.creationOn" type="date" /></UFormField><UFormField label="Початок реалізації"><UInput :model-value="draft.implementationOn ?? ''" type="date" @update:model-value="draft.implementationOn = nullableText($event)" /></UFormField><UFormField label="Завершення"><UInput :model-value="draft.completionOn ?? ''" type="date" @update:model-value="draft.completionOn = nullableText($event)" /></UFormField></div></UCard>

      <UCard><template #header><div class="card-header"><h2>Позначки</h2><UButton to="/invest-projects/dictionaries" color="neutral" variant="ghost" size="sm">Керувати довідниками</UButton></div></template><div class="tag-grid"><UCheckbox v-for="tag in initial?.tags ?? []" :key="tag.id" :label="tag.name" :model-value="draft.tagIds.includes(tag.id)" @update:model-value="toggleTag(tag.id, Boolean($event))" /></div></UCard>

      <UCard><template #header><div class="card-header"><div><h2>Адреси</h2><p>Знайдіть адресу або уточніть поля та координати вручну.</p></div><UButton type="button" color="neutral" variant="soft" @click="addAddress">Додати адресу</UButton></div></template><div v-if="draft.addresses.length" class="address-list"><fieldset v-for="(address,index) in draft.addresses" :key="address.id ?? index"><legend>Адреса {{ index + 1 }}</legend><GeocodingAddressSearch :selected-label="selectedAddressLabel(index)" @select="selectAddressSuggestion(index, $event)" /><div class="form-grid"><UFormField label="Місто"><UInput :model-value="address.city ?? ''" @update:model-value="setAddressText(index,'city',$event)" /></UFormField><UFormField label="Поштовий індекс"><UInput :model-value="address.postcode ?? ''" @update:model-value="setAddressText(index,'postcode',$event)" /></UFormField><UFormField label="Область"><UInput :model-value="address.region ?? ''" @update:model-value="setAddressText(index,'region',$event)" /></UFormField><UFormField label="Район"><UInput :model-value="address.district ?? ''" @update:model-value="setAddressText(index,'district',$event)" /></UFormField><UFormField label="Вулиця"><UInput :model-value="address.street ?? ''" @update:model-value="setAddressText(index,'street',$event)" /></UFormField><UFormField label="Будинок"><UInput :model-value="address.building ?? ''" @update:model-value="setAddressText(index,'building',$event)" /></UFormField><UFormField label="Квартира / офіс"><UInput :model-value="address.apartment ?? ''" @update:model-value="setAddressText(index,'apartment',$event)" /></UFormField><UFormField label="Країна"><UInput :model-value="address.country ?? ''" @update:model-value="setAddressText(index,'country',$event)" /></UFormField><UFormField label="Широта"><UInput :model-value="address.latitude?.toString() ?? ''" inputmode="decimal" @update:model-value="setCoordinate(index,'latitude',$event)" /></UFormField><UFormField label="Довгота"><UInput :model-value="address.longitude?.toString() ?? ''" inputmode="decimal" @update:model-value="setCoordinate(index,'longitude',$event)" /></UFormField></div><UButton type="button" color="error" variant="ghost" size="sm" @click="removeAddress(index)">Прибрати адресу</UButton></fieldset><ClientOnly v-if="addressMarkers.length"><InvestmentProjectsMap :markers="addressMarkers" :min-height="360" :tile-url="mapTiles.urlTemplate" :provider-attribution="mapTiles.providerAttribution" label="Попередній перегляд адрес проєкту" /><template #fallback><div class="address-map-fallback" role="status">Завантажуємо мапу адрес…</div></template></ClientOnly></div><UEmpty v-else icon="i-lucide-map-pin" title="Адрес ще немає" description="Проєкт можна зберегти без адреси або додати кілька місць." /></UCard>

      <UCard><template #header><div class="card-header"><div><h2>Обкладинка й галерея</h2><p>Перевірте кадрування, підписи й порядок до публікації.</p></div><span>{{ draft.galleryItems.length }} у галереї</span></div></template><div class="cover-editor"><div class="cover-preview"><img v-if="coverObject && objectImage(coverObject.id)" :src="objectImage(coverObject.id) ?? ''" :alt="`Обкладинка: ${draft.title || 'новий проєкт'}`" /><div v-else aria-hidden="true"><UIcon name="i-lucide-image-off" /></div></div><div class="dv-actions cover-editor__actions"><strong v-if="coverObject">{{ coverObject.originalName }}</strong><span v-else>Обкладинку ще не обрано</span><div class="upload-row"><label class="file-button">{{ uploading ? 'Завантаження…' : draft.coverObjectId ? 'Замінити обкладинку' : 'Обрати обкладинку' }}<input type="file" accept="image/*" :disabled="uploading" @change="uploadCover" /></label><UButton v-if="draft.coverObjectId" type="button" color="neutral" variant="ghost" @click="draft.coverObjectId=null">Прибрати</UButton></div></div></div><div class="gallery-heading"><div><h3>Зображення галереї</h3><p>Перший елемент показується найбільшим на публічній сторінці.</p></div><label class="file-button">Додати зображення<input type="file" accept="image/*" :disabled="uploading" @change="uploadGallery" /></label></div><ol v-if="draft.galleryItems.length" class="gallery-editor"><li v-for="(item,index) in draft.galleryItems" :key="item.id ?? `${item.objectId}:${index}`"><div class="gallery-editor__preview"><img v-if="objectImage(item.objectId)" :src="objectImage(item.objectId) ?? ''" :alt="item.caption ?? objectName(item.objectId)" /><span v-else aria-hidden="true"><UIcon name="i-lucide-image-off" /></span></div><div class="gallery-editor__fields"><strong>{{ objectName(item.objectId) }}</strong><UInput :model-value="item.caption ?? ''" maxlength="500" placeholder="Підпис для відвідувачів" @update:model-value="item.caption=nullableText($event)" /></div><div class="dv-actions gallery-editor__actions"><UButton type="button" color="neutral" variant="ghost" :disabled="index === 0" aria-label="Перемістити зображення раніше" @click="moveGalleryItem(index,-1)"><UIcon name="i-lucide-arrow-up" aria-hidden="true" /></UButton><UButton type="button" color="neutral" variant="ghost" :disabled="index === draft.galleryItems.length - 1" aria-label="Перемістити зображення пізніше" @click="moveGalleryItem(index,1)"><UIcon name="i-lucide-arrow-down" aria-hidden="true" /></UButton><UButton type="button" color="error" variant="ghost" @click="removeGalleryItem(index)">Прибрати</UButton></div></li></ol><UEmpty v-else icon="i-lucide-images" title="Галерея порожня" description="Додайте одне або кілька зображень з описовими підписами." /></UCard>

      <UCard><template #header><h2>Документи</h2></template><div class="upload-row"><label class="file-button">Додати документ<input type="file" :disabled="uploading" @change="uploadDocument" /></label></div><ol class="attachment-list"><li v-for="(item,index) in draft.documents" :key="item.id ?? `${item.objectId}:${index}`"><span>{{ objectName(item.objectId) }}</span><UInput v-model="item.title" :aria-label="`Назва документа ${index + 1}`" maxlength="300" /><UButton type="button" color="error" variant="ghost" @click="draft.documents.splice(index,1)">Прибрати</UButton></li></ol></UCard>

      <div class="form-actions"><UButton type="button" color="neutral" variant="outline" to="/invest-projects">Скасувати</UButton><UButton v-if="isCreating" type="button" color="neutral" variant="soft" :loading="saving" @click="save(true)">Зберегти й створити ще</UButton><UButton type="submit" :loading="saving" :disabled="isArchived">Зберегти</UButton></div>
    </form>
  </main>
</template>

<style scoped>

.invest-form > header,
.card-header {
  display: flex;
  justify-content: space-between;
  gap: var(--dv-space-5);
}

.invest-form > header {
  align-items: flex-end;
}

.card-header {
  align-items: center;
}

.invest-form header p {
  color: var(--ui-primary);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.invest-form header h1 {
  margin: var(--dv-space-1) 0;
  font-size: var(--dv-title-page);
}

.invest-form header span,
.card-header p,
.gallery-heading p,
.gallery-editor__fields strong {
  color: var(--ui-text-muted);
}

.invest-form form {
  display: grid;
  gap: var(--dv-space-4);
}

.invest-form h2,
.gallery-heading h3 {
  margin: 0;
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--dv-space-4);
}

.form-grid .wide {
  grid-column: 1 / -1;
}

.card-header p,
.gallery-heading p {
  margin: var(--dv-space-1) 0 0;
}

.key-steps-toggle {
  margin: var(--dv-space-4) 0;
}

.tag-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: var(--dv-space-3);
}

.address-list {
  display: grid;
  gap: var(--dv-space-4);
}

.address-list fieldset {
  display: grid;
  gap: var(--dv-space-4);
  padding: var(--dv-space-4);
  border: var(--dv-border-width) solid var(--ui-border);
  border-radius: var(--dv-radius-sm);
}

.address-list legend {
  padding: 0 var(--dv-space-2);
  font-weight: var(--dv-weight-bold);
}

.address-map-fallback {
  display: grid;
  min-height: 360px;
  place-items: center;
  background: var(--ui-bg-elevated);
  color: var(--ui-text-muted);
}

.upload-row {
  display: flex;
  align-items: center;
  gap: var(--dv-space-3);
  margin: 0;
}

.file-button {
  position: relative;
  display: inline-block;
  padding: var(--dv-space-2) var(--dv-space-3);
  overflow: hidden;
  color: var(--dv-text-inverse);
  background: var(--ui-primary);
  border-radius: var(--dv-radius-sm);
  font-weight: var(--dv-weight-bold);
  cursor: pointer;
}

.file-button:focus-within {
  outline: 3px solid currentColor;
  outline-offset: 3px;
}

.file-button input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
}

.cover-editor {
  display: grid;
  grid-template-columns: minmax(260px, 0.8fr) 1fr;
  gap: var(--dv-space-5);
  align-items: center;
}

.cover-preview,
.gallery-editor__preview {
  display: grid;
  overflow: hidden;
  place-items: center;
  background: var(--ui-bg-elevated, var(--dv-surface-sunken));
  color: var(--ui-text-muted);
}

.cover-preview {
  aspect-ratio: 16 / 9;
}

.cover-preview img,
.gallery-editor__preview img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.cover-editor__actions,
.gallery-editor__fields {
  display: grid;
  gap: var(--dv-space-3);
}

.gallery-heading {
  display: flex;
  align-items: end;
  justify-content: space-between;
  gap: var(--dv-space-4);
  margin: var(--dv-space-6) 0 var(--dv-space-3);
  padding-top: var(--dv-space-5);
  border-top: var(--dv-border-width) solid var(--ui-border);
}

.gallery-editor,
.attachment-list {
  display: grid;
  gap: var(--dv-space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.gallery-editor li {
  display: grid;
  grid-template-columns: 180px minmax(0, 1fr) auto;
  gap: var(--dv-space-3);
  align-items: center;
  padding: var(--dv-space-2);
  border: var(--dv-border-width) solid var(--ui-border);
  border-radius: var(--dv-radius-sm);
}

.gallery-editor__preview {
  aspect-ratio: 16 / 9;
  border-radius: var(--dv-radius-xs);
}

.gallery-editor__actions {
  display: flex;
  align-items: center;
}

.attachment-list li {
  display: grid;
  grid-template-columns: minmax(180px, 1fr) 2fr auto;
  gap: var(--dv-space-2);
  align-items: center;
  padding: var(--dv-space-2);
  border: var(--dv-border-width) solid var(--ui-border);
  border-radius: var(--dv-radius-sm);
}

.form-actions {
  position: sticky;
  bottom: var(--dv-space-2);
  display: flex;
  justify-content: flex-end;
  gap: var(--dv-space-2);
  padding: var(--dv-space-3);
  background: color-mix(in srgb, var(--ui-bg) 92%, transparent);
  border: var(--dv-border-width) solid var(--ui-border);
  border-radius: var(--dv-radius-sm);
}

@media (max-width: 700px) {
  .invest-form > header,
  .card-header,
  .gallery-heading {
    align-items: flex-start;
    flex-direction: column;
  }

  .form-grid,
  .tag-grid,
  .cover-editor,
  .gallery-editor li,
  .attachment-list li {
    grid-template-columns: 1fr;
  }

  .form-grid .wide {
    grid-column: auto;
  }

  .gallery-editor__preview {
    max-width: 280px;
  }

  .gallery-editor__actions,
  .form-actions {
    flex-wrap: wrap;
  }
}
</style>
