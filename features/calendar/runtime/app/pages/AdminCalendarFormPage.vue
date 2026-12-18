<script setup lang="ts">
import { describeMutationFailure } from '@dosvit/admin-forms/mutation-failure'
import {
  type CalendarEventWrite,
  calendarEventWriteSchema,
  emptyCalendarDocument,
} from '@dosvit/contracts/calendar'
import type { GeocodingSuggestion } from '@dosvit/contracts/geocoding'
import type { ReadyStoredObject } from '@dosvit/contracts/stored-objects'
import GeocodingAddressSearch from '@dosvit/geocoding-ui/vue'
import RichTextEditor from '@dosvit/rich-text/vue'
import { navigateTo, useAsyncData, useRoute } from 'nuxt/app'
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'

import { calendarFeatureDefinition } from '../../../definition'
import {
  calendarIsoToLocalDateTime,
  calendarLocalDateTimeToIso,
} from '../../calendar-view'
import { useCalendarClient } from '../../use-calendar-client'

type GalleryWrite = CalendarEventWrite['gallery'][number]
type AttachmentWrite = CalendarEventWrite['attachments'][number]

const municipalityTimezone = 'Europe/Kyiv'
const route = useRoute()
const client = useCalendarClient()
const eventId =
  typeof route.params.eventId === 'string' ? route.params.eventId : null
const isCreating = eventId === null

const { data: initialData, error: loadError } = await useAsyncData(
  `calendar-admin-form:${eventId ?? 'new'}`,
  async () => {
    const [references, event] = await Promise.all([
      client.admin.references({}),
      eventId ? client.admin.get({ id: eventId }) : Promise.resolve(null),
    ])
    return { references, event }
  },
)

const initialEvent = initialData.value?.event
const initialStart = new Date()
initialStart.setUTCMinutes(0, 0, 0)
initialStart.setUTCHours(initialStart.getUTCHours() + 1)
const initialEnd = new Date(initialStart.getTime() + 60 * 60 * 1_000)
const fallbackType =
  initialData.value?.references.types.find((type) => type.isActive)?.id ?? ''

const draft = reactive<CalendarEventWrite>({
  slug: initialEvent?.slug ?? '',
  title: initialEvent?.title ?? '',
  typeId: initialEvent?.type.id ?? fallbackType,
  tagIds: initialEvent?.tags.map((tag) => tag.id) ?? [],
  sortOrder: initialEvent?.sortOrder ?? null,
  startAt: initialEvent?.startAt ?? initialStart.toISOString(),
  endAt: initialEvent?.endAt ?? initialEnd.toISOString(),
  organizer: initialEvent?.organizer
    ? {
        kind: initialEvent.organizer.kind,
        id:
          initialEvent.organizer.kind === 'community-structure-unit'
            ? initialEvent.organizer.unit.id
            : initialEvent.organizer.enterprise.id,
      }
    : null,
  territorialUnitId: initialEvent?.territorialUnit?.id ?? null,
  address: initialEvent?.address ? { ...initialEvent.address } : null,
  registrationUrl: initialEvent?.registrationUrl ?? null,
  body: initialEvent?.body ?? structuredClone(emptyCalendarDocument),
  coverObjectId: initialEvent?.cover?.id ?? null,
  gallery:
    initialEvent?.gallery.map((item) => ({
      id: item.id,
      objectId: item.object.id,
      caption: item.caption,
      sortOrder: item.sortOrder,
    })) ?? [],
  attachments:
    initialEvent?.attachments.map((item) => ({
      id: item.id,
      objectId: item.object.id,
      title: item.title,
      sortOrder: item.sortOrder,
    })) ?? [],
  newsTagId: initialEvent?.newsTagId ?? null,
  documentTagId: initialEvent?.documentTagId ?? null,
})

const startLocal = ref(
  calendarIsoToLocalDateTime(draft.startAt, municipalityTimezone),
)
const endLocal = ref(
  calendarIsoToLocalDateTime(draft.endAt, municipalityTimezone),
)
const addressEnabled = ref(draft.address !== null)
const savedSnapshot = ref(
  JSON.stringify({
    draft,
    startLocal: startLocal.value,
    endLocal: endLocal.value,
  }),
)
const validationMessages = ref<string[]>([])
const saveError = ref('')
const saving = ref(false)
const uploading = ref<'cover' | 'gallery' | 'attachment' | null>(null)
const uploadedObjectNames = reactive<Record<string, string>>(
  Object.fromEntries([
    ...(initialEvent?.cover
      ? [[initialEvent.cover.id, initialEvent.cover.originalName]]
      : []),
    ...(initialEvent?.gallery.map((item) => [
      item.object.id,
      item.object.originalName,
    ]) ?? []),
    ...(initialEvent?.attachments.map((item) => [
      item.object.id,
      item.object.originalName,
    ]) ?? []),
  ]),
)
const canEdit = computed(() => isCreating || initialEvent?.state !== 'archived')

// The notice names the transition; offer it, then start the form again.
const restoring = ref(false)
const restoreError = ref('')
async function restoreForEditing(): Promise<void> {
  if (!eventId) {
    return
  }
  restoring.value = true
  restoreError.value = ''
  try {
    await client.admin.restore({ id: eventId })
    window.location.reload()
  } catch (error) {
    restoreError.value = describeMutationFailure(error, {
      conflict: 'Подія вже не в архіві. Оновіть сторінку.',
      fallback: 'Не вдалося відновити подію. Спробуйте ще раз.',
    })
    restoring.value = false
  }
}
const hasChanges = computed(
  () =>
    canEdit.value &&
    JSON.stringify({
      draft,
      startLocal: startLocal.value,
      endLocal: endLocal.value,
    }) !== savedSnapshot.value,
)

const typeOptions = computed(() =>
  (initialData.value?.references.types ?? [])
    .filter((type) => type.isActive || type.id === initialEvent?.type.id)
    .map((type) => ({
      label: type.isActive ? type.label : `${type.label} · неактивний`,
      value: type.id,
    })),
)
const organizerOptions = computed(() => [
  { label: 'Не вказано', value: 'none' },
  ...(initialData.value?.references.communityStructureUnits ?? []).map(
    (unit) => ({
      label: `Структура · ${unit.label}`,
      value: `community-structure-unit:${unit.id}`,
    }),
  ),
  ...(initialData.value?.references.enterprises ?? []).map((enterprise) => ({
    label: `Підприємство · ${enterprise.title}`,
    value: `enterprise:${enterprise.id}`,
  })),
])
const organizerValue = computed({
  get(): string {
    return draft.organizer
      ? `${draft.organizer.kind}:${draft.organizer.id}`
      : 'none'
  },
  set(value: string): void {
    if (value === 'none') {
      draft.organizer = null
      return
    }
    const separator = value.indexOf(':')
    const kind = value.slice(0, separator)
    const id = value.slice(separator + 1)
    draft.organizer =
      kind === 'enterprise'
        ? { kind: 'enterprise', id }
        : { kind: 'community-structure-unit', id }
  },
})
const territorialUnitValue = computed({
  get: () => draft.territorialUnitId ?? 'none',
  set: (value: string) => {
    draft.territorialUnitId = value === 'none' ? null : value
  },
})
const newsTagValue = computed({
  get: () => draft.newsTagId ?? 'none',
  set: (value: string) => {
    draft.newsTagId = value === 'none' ? null : value
  },
})
const documentTagValue = computed({
  get: () => draft.documentTagId ?? 'none',
  set: (value: string) => {
    draft.documentTagId = value === 'none' ? null : value
  },
})

function toggleTag(tagId: string, checked: boolean): void {
  draft.tagIds = checked
    ? [...new Set([...draft.tagIds, tagId])]
    : draft.tagIds.filter((id) => id !== tagId)
}

function toggleAddress(value: boolean): void {
  addressEnabled.value = value
  draft.address = value
    ? (draft.address ?? {
        displayLabel: '',
        country: null,
        countryCode: null,
        region: null,
        district: null,
        locality: null,
        street: null,
        building: null,
        apartment: null,
        postcode: null,
        latitude: null,
        longitude: null,
      })
    : null
}

function selectAddressSuggestion(suggestion: GeocodingSuggestion): void {
  if (!draft.address) toggleAddress(true)
  if (!draft.address) return
  Object.assign(draft.address, {
    displayLabel: suggestion.displayLabel,
    country: suggestion.country,
    countryCode: suggestion.countryCode,
    region: suggestion.region,
    district: suggestion.district,
    locality: suggestion.locality,
    street: suggestion.street,
    building: suggestion.building,
    postcode: suggestion.postcode,
    latitude: suggestion.latitude,
    longitude: suggestion.longitude,
  })
}

function selectedFile(event: Event): File | null {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0] ?? null
  input.value = ''
  return file
}

async function uploadObject(
  event: Event,
  target: 'cover' | 'gallery' | 'attachment',
): Promise<void> {
  const file = selectedFile(event)
  if (!file) return
  if (target !== 'attachment' && !file.type.startsWith('image/')) {
    saveError.value = 'Для обкладинки й галереї оберіть зображення.'
    return
  }

  uploading.value = target
  saveError.value = ''
  try {
    const object: ReadyStoredObject = await client.uploadObject(file)
    if (target !== 'attachment' && !object.mediaType.startsWith('image/')) {
      throw new Error('Uploaded object is not an image.')
    }
    uploadedObjectNames[object.id] = object.originalName
    if (target === 'cover') {
      draft.coverObjectId = object.id
      return
    }
    if (target === 'gallery') {
      const item: GalleryWrite = {
        objectId: object.id,
        caption: null,
        sortOrder: draft.gallery.length,
      }
      draft.gallery.push(item)
      return
    }
    const item: AttachmentWrite = {
      objectId: object.id,
      title: object.originalName.slice(0, 300),
      sortOrder: draft.attachments.length,
    }
    draft.attachments.push(item)
  } catch {
    saveError.value = 'Файл не завантажено. Перевірте формат і розмір до 10 МБ.'
  } finally {
    uploading.value = null
  }
}

function removeGalleryItem(index: number): void {
  draft.gallery.splice(index, 1)
  draft.gallery.forEach((item, position) => {
    item.sortOrder = position
  })
}

function removeAttachment(index: number): void {
  draft.attachments.splice(index, 1)
  draft.attachments.forEach((item, position) => {
    item.sortOrder = position
  })
}

function nullableText(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0
    ? value.trim()
    : null
}

function nullableNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

async function save(): Promise<void> {
  validationMessages.value = []
  saveError.value = ''
  try {
    draft.startAt = calendarLocalDateTimeToIso(
      startLocal.value,
      municipalityTimezone,
    )
    draft.endAt = calendarLocalDateTimeToIso(
      endLocal.value,
      municipalityTimezone,
    )
  } catch {
    validationMessages.value = [
      'Дата й час мають бути чинними для часового поясу громади.',
    ]
    return
  }

  const normalized = {
    ...draft,
    sortOrder: nullableNumber(draft.sortOrder),
    registrationUrl: nullableText(draft.registrationUrl),
    coverObjectId: nullableText(draft.coverObjectId),
    address: draft.address
      ? {
          ...draft.address,
          country: nullableText(draft.address.country),
          countryCode: nullableText(draft.address.countryCode),
          region: nullableText(draft.address.region),
          district: nullableText(draft.address.district),
          locality: nullableText(draft.address.locality),
          street: nullableText(draft.address.street),
          building: nullableText(draft.address.building),
          apartment: nullableText(draft.address.apartment),
          postcode: nullableText(draft.address.postcode),
          latitude: nullableNumber(draft.address.latitude),
          longitude: nullableNumber(draft.address.longitude),
        }
      : null,
    gallery: draft.gallery.map((item) => ({
      ...item,
      caption: nullableText(item.caption),
    })),
    attachments: draft.attachments.map((item) => ({
      ...item,
      title: nullableText(item.title),
    })),
  }
  const parsed = calendarEventWriteSchema.safeParse(normalized)
  if (!parsed.success) {
    validationMessages.value = parsed.error.issues.map((issue) => issue.message)
    return
  }

  saving.value = true
  try {
    if (eventId) {
      await client.admin.update({ id: eventId, ...parsed.data })
    } else {
      await client.admin.create(parsed.data)
    }
    savedSnapshot.value = JSON.stringify({
      draft,
      startLocal: startLocal.value,
      endLocal: endLocal.value,
    })
    await navigateTo('/calendar')
  } catch {
    saveError.value =
      'Подію не збережено. Перевірте slug, довідники, об’єкти та права доступу.'
  } finally {
    saving.value = false
  }
}

function shouldLeave(): boolean {
  return (
    !hasChanges.value ||
    globalThis.confirm('Є незбережені зміни. Залишити сторінку без збереження?')
  )
}

function beforeUnload(event: BeforeUnloadEvent): void {
  if (!hasChanges.value) {
    return
  }
  event.preventDefault()
}

onBeforeRouteLeave(() => shouldLeave())
onMounted(() => globalThis.addEventListener('beforeunload', beforeUnload))
onBeforeUnmount(() =>
  globalThis.removeEventListener('beforeunload', beforeUnload),
)
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy calendar-form">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">{{ calendarFeatureDefinition.label }}</p>
        <h1 class="dv-page-header__title">{{ isCreating ? 'Нова подія' : 'Подія календаря' }}</h1>
        <span class="dv-page-header__lead">
          Час події вводиться у часовому поясі громади
          <code>Europe/Kyiv</code>.
        </span>
      </div>
      <UButton to="/calendar" color="neutral" variant="ghost" leading-icon="i-lucide-arrow-left">
        До списку
      </UButton>
    </header>

    <UAlert
      v-if="loadError || !initialData"
      color="error"
      variant="subtle"
      title="Форму не завантажено"
      description="Не вдалося отримати подію або довідники."
    />

    <form v-else class="calendar-form__body" @submit.prevent="save">
      <UAlert
        v-if="!canEdit"
        class="calendar-form__readonly"
        color="warning"
        variant="subtle"
        title="Подія доступна лише для перегляду"
        :description="
          restoreError || 'Архівну подію можна змінити, відновивши її як чернетку.'
        "
      >
        <template #actions>
          <UButton
            type="button"
            size="sm"
            icon="i-lucide-pencil"
            :loading="restoring"
            @click="restoreForEditing"
          >
            Відновити й редагувати
          </UButton>
        </template>
      </UAlert>

      <section>
        <div class="section-heading">
          <span>01</span>
          <div>
            <h2>Подія й маршрут</h2>
            <p>Slug формує стабільну публічну адресу календаря.</p>
          </div>
        </div>
        <div class="section-fields">
          <UFormField label="Назва" required>
            <UInput
              v-model="draft.title"
              maxlength="100"
              :disabled="!canEdit"
              class="field-wide"
            />
          </UFormField>
          <UFormField label="Slug" required>
            <UInput
              v-model="draft.slug"
              maxlength="300"
              placeholder="den-hromady"
              :disabled="!canEdit"
              class="field-wide"
            />
          </UFormField>
          <div class="field-grid">
            <UFormField label="Тип" required>
              <USelect
                v-model="draft.typeId"
                :items="typeOptions"
                value-key="value"
                :disabled="!canEdit"
              />
            </UFormField>
            <UFormField label="Порядок">
              <UInput
                v-model.number="draft.sortOrder"
                type="number"
                :disabled="!canEdit"
              />
            </UFormField>
          </div>
          <fieldset class="tag-picker" :disabled="!canEdit">
            <legend>Теги</legend>
            <label
              v-for="tag in initialData.references.tags"
              :key="tag.id"
              :class="{ inactive: !tag.isActive }"
            >
              <input
                type="checkbox"
                :checked="draft.tagIds.includes(tag.id)"
                :disabled="
                  !tag.isActive && !initialEvent?.tags.some((item) => item.id === tag.id)
                "
                @change="
                  toggleTag(
                    tag.id,
                    ($event.target as HTMLInputElement).checked,
                  )
                "
              />
              <i :style="{ background: tag.color }" />
              <span>{{ tag.label }}</span>
            </label>
          </fieldset>
        </div>
      </section>

      <section>
        <div class="section-heading">
          <span>02</span>
          <div>
            <h2>Час і місце</h2>
            <p>Кінець може збігатися з початком, але не передувати йому.</p>
          </div>
        </div>
        <div class="section-fields">
          <div class="field-grid">
            <UFormField label="Початок" required>
              <UInput
                v-model="startLocal"
                type="datetime-local"
                :disabled="!canEdit"
              />
            </UFormField>
            <UFormField label="Завершення" required>
              <UInput
                v-model="endLocal"
                type="datetime-local"
                :disabled="!canEdit"
              />
            </UFormField>
          </div>
          <div class="field-grid">
            <UFormField label="Населений пункт">
              <USelect
                v-model="territorialUnitValue"
                :items="[
                  { label: 'Не вказано', value: 'none' },
                  ...initialData.references.territorialUnits.map((unit) => ({
                    label: unit.label,
                    value: unit.id,
                  })),
                ]"
                value-key="value"
                :disabled="!canEdit"
              />
            </UFormField>
            <UFormField label="Посилання на реєстрацію">
              <UInput
                v-model="draft.registrationUrl"
                type="url"
                maxlength="2048"
                :disabled="!canEdit"
                placeholder="https://…"
              />
            </UFormField>
          </div>
          <USwitch
            :model-value="addressEnabled"
            label="Додати структуровану адресу"
            :disabled="!canEdit"
            @update:model-value="toggleAddress"
          />
          <div v-if="draft.address" class="address-fields">
            <GeocodingAddressSearch
              :selected-label="draft.address.latitude !== null && draft.address.longitude !== null ? 'Координати адреси заповнено' : null"
              :disabled="!canEdit"
              @select="selectAddressSuggestion"
            />
            <UFormField label="Адреса для показу" required>
              <UInput
                v-model="draft.address.displayLabel"
                maxlength="1000"
                :disabled="!canEdit"
                class="field-wide"
              />
            </UFormField>
            <div class="field-grid">
              <UFormField label="Населений пункт">
                <UInput
                  v-model="draft.address.locality"
                  maxlength="300"
                  :disabled="!canEdit"
                />
              </UFormField>
              <UFormField label="Вулиця">
                <UInput
                  v-model="draft.address.street"
                  maxlength="300"
                  :disabled="!canEdit"
                />
              </UFormField>
              <UFormField label="Будинок">
                <UInput
                  v-model="draft.address.building"
                  maxlength="80"
                  :disabled="!canEdit"
                />
              </UFormField>
              <UFormField label="Індекс">
                <UInput
                  v-model="draft.address.postcode"
                  maxlength="20"
                  :disabled="!canEdit"
                />
              </UFormField>
              <UFormField label="Широта">
                <UInput
                  v-model.number="draft.address.latitude"
                  type="number"
                  step="any"
                  :disabled="!canEdit"
                />
              </UFormField>
              <UFormField label="Довгота">
                <UInput
                  v-model.number="draft.address.longitude"
                  type="number"
                  step="any"
                  :disabled="!canEdit"
                />
              </UFormField>
            </div>
          </div>
        </div>
      </section>

      <section>
        <div class="section-heading">
          <span>03</span>
          <div>
            <h2>Організатор і зв’язки</h2>
            <p>
              Організатор посилається на структуру або підприємство, пов’язані
              матеріали — на спільні теги.
            </p>
          </div>
        </div>
        <div class="section-fields">
          <UFormField label="Організатор">
            <USelect
              v-model="organizerValue"
              :items="organizerOptions"
              value-key="value"
              :disabled="!canEdit"
              class="field-wide"
            />
          </UFormField>
          <div class="field-grid">
            <UFormField label="Тег новин">
              <USelect
                v-model="newsTagValue"
                :items="[
                  { label: 'Не пов’язувати', value: 'none' },
                  ...initialData.references.newsTags.map((tag) => ({
                    label: tag.label,
                    value: tag.id,
                  })),
                ]"
                value-key="value"
                :disabled="!canEdit"
              />
            </UFormField>
            <UFormField label="Тег документів">
              <USelect
                v-model="documentTagValue"
                :items="[
                  { label: 'Не пов’язувати', value: 'none' },
                  ...initialData.references.documentTags.map((tag) => ({
                    label: tag.title,
                    value: tag.id,
                  })),
                ]"
                value-key="value"
                :disabled="!canEdit"
              />
            </UFormField>
          </div>
        </div>
      </section>

      <section class="content-section">
        <div class="section-heading">
          <span>04</span>
          <div>
            <h2>Опис події</h2>
            <p>Додайте опис, програму та іншу корисну інформацію для відвідувачів.</p>
          </div>
        </div>
        <RichTextEditor
          v-if="canEdit"
          v-model="draft.body"
          managed-images
          :upload-image="client.uploadObject"
        />
        <div
          v-else-if="initialEvent"
          class="calendar-form__preview"
          v-html="initialEvent.bodyHtml"
        />
      </section>

      <section>
        <div class="section-heading">
          <span>05</span>
          <div>
            <h2>Медіа й файли</h2>
            <p>Додайте обкладинку, фотографії та матеріали події.</p>
          </div>
        </div>
        <div class="section-fields">
          <div class="dv-dropzone calendar-form__upload">
            <span>Обкладинка</span>
            <p v-if="draft.coverObjectId">{{ uploadedObjectNames[draft.coverObjectId] ?? 'Збережене зображення' }}</p>
            <p v-else>Зображення не вибрано.</p>
            <div v-if="canEdit">
              <label><span>{{ uploading === 'cover' ? 'Завантажуємо…' : 'Завантажити зображення' }}</span><input type="file" accept="image/avif,image/gif,image/jpeg,image/png,image/webp" :disabled="uploading !== null" @change="uploadObject($event, 'cover')" /></label>
              <UButton v-if="draft.coverObjectId" type="button" color="neutral" variant="ghost" size="xs" @click="draft.coverObjectId = null">Прибрати</UButton>
            </div>
          </div>

          <div class="relation-heading">
            <h3>Галерея</h3>
            <label v-if="canEdit" class="calendar-form__file-button"><span>{{ uploading === 'gallery' ? 'Завантажуємо…' : 'Додати фото' }}</span><input type="file" accept="image/avif,image/gif,image/jpeg,image/png,image/webp" :disabled="uploading !== null" @change="uploadObject($event, 'gallery')" /></label>
          </div>
          <div class="relation-list">
            <div v-for="(item, index) in draft.gallery" :key="item.id ?? index">
              <strong class="calendar-form__object-name">{{ uploadedObjectNames[item.objectId] ?? 'Збережене зображення' }}</strong>
              <UInput
                v-model="item.caption"
                placeholder="Підпис"
                maxlength="300"
                :disabled="!canEdit"
              />
              <UInput
                v-model.number="item.sortOrder"
                type="number"
                :aria-label="`Порядок фото ${index + 1}`"
                :disabled="!canEdit"
              />
              <UButton
                v-if="canEdit"
                type="button"
                color="error"
                variant="ghost"
                size="xs"
                @click="removeGalleryItem(index)"
              >
                Вилучити
              </UButton>
            </div>
          </div>

          <div class="relation-heading">
            <h3>Вкладення</h3>
            <label v-if="canEdit" class="calendar-form__file-button"><span>{{ uploading === 'attachment' ? 'Завантажуємо…' : 'Додати файл' }}</span><input type="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.ods,.odt,.txt,.csv,image/*,video/mp4" :disabled="uploading !== null" @change="uploadObject($event, 'attachment')" /></label>
          </div>
          <div class="relation-list">
            <div
              v-for="(item, index) in draft.attachments"
              :key="item.id ?? index"
            >
              <strong class="calendar-form__object-name">{{ uploadedObjectNames[item.objectId] ?? 'Збережений файл' }}</strong>
              <UInput
                v-model="item.title"
                placeholder="Назва"
                maxlength="300"
                :disabled="!canEdit"
              />
              <UInput
                v-model.number="item.sortOrder"
                type="number"
                :aria-label="`Порядок вкладення ${index + 1}`"
                :disabled="!canEdit"
              />
              <UButton
                v-if="canEdit"
                type="button"
                color="error"
                variant="ghost"
                size="xs"
                @click="removeAttachment(index)"
              >
                Вилучити
              </UButton>
            </div>
          </div>
        </div>
      </section>

      <footer>
        <div aria-live="polite">
          <UAlert
            v-if="validationMessages.length"
            color="warning"
            variant="subtle"
            title="Перевірте поля"
            :description="validationMessages.join(' ')"
          />
          <UAlert
            v-else-if="saveError"
            color="error"
            variant="subtle"
            title="Збереження не виконано"
            :description="saveError"
          />
          <p v-else-if="hasChanges">Є незбережені зміни.</p>
          <p v-else-if="canEdit">Усі зміни збережено.</p>
          <p v-else>Життєвим циклом керуйте зі списку.</p>
        </div>
        <div class="form-actions">
          <UButton to="/calendar" color="neutral" variant="ghost">
            {{ canEdit ? 'Скасувати' : 'Закрити' }}
          </UButton>
          <UButton
            v-if="canEdit"
            type="submit"
            :loading="saving"
            :disabled="!hasChanges || saving || uploading !== null"
          >
            {{ isCreating ? 'Створити чернетку' : 'Зберегти зміни' }}
          </UButton>
        </div>
      </footer>
    </form>
  </main>
</template>

<style scoped>
code {
  padding: 0.12em 0.35em;
  color: var(--dv-text);
  background: var(--dv-warning-soft);
  border-radius: var(--dv-radius-xs);
}

.calendar-form__body {
  overflow: hidden;
  background: white;
  border: var(--dv-border-width) solid var(--ui-border);
  box-shadow: var(--dv-shadow-md);
}

.calendar-form__readonly {
  margin: var(--dv-space-6) var(--dv-space-6) 0;
}

.calendar-form__body > section {
  display: grid;
  grid-template-columns: 260px minmax(0, 1fr);
  gap: var(--dv-space-8);
  padding: var(--dv-space-8);
  border-bottom: var(--dv-border-width) solid var(--ui-border);
}

.section-heading {
  display: flex;
  gap: var(--dv-space-3);
  align-items: flex-start;
}

.section-heading > span {
  color: var(--ui-primary);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
}

.section-heading h2,
.section-heading p {
  margin: 0;
}

.section-heading h2 {
  font-size: var(--dv-text-xl);
  letter-spacing: var(--dv-tracking-tight);
}

.section-heading p {
  margin-top: var(--dv-space-2);
  color: var(--ui-text-muted);
  font-size: var(--dv-text-xs);
  line-height: var(--dv-leading-normal);
}

.section-fields {
  display: grid;
  gap: var(--dv-space-4);
  min-width: 0;
}

.field-wide {
  width: 100%;
}

.field-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--dv-space-3);
}

.tag-picker {
  display: flex;
  flex-wrap: wrap;
  gap: var(--dv-space-2);
  padding: 0;
  border: 0;
}

.tag-picker legend {
  width: 100%;
  margin-bottom: var(--dv-space-2);
  color: var(--ui-text-muted);
  font-size: var(--dv-text-xs);
}

.tag-picker label {
  display: inline-flex;
  gap: var(--dv-space-2);
  align-items: center;
  padding: var(--dv-space-2) var(--dv-space-2);
  cursor: pointer;
  background: var(--ui-bg-muted);
  font-size: var(--dv-text-xs);
}

.tag-picker label.inactive {
  opacity: 0.62;
}

.tag-picker i {
  width: 8px;
  height: 8px;
}

.address-fields {
  display: grid;
  gap: var(--dv-space-3);
  padding: var(--dv-space-4);
  background: var(--ui-bg-muted);
}

.content-section {
  grid-template-columns: 1fr !important;
}

.calendar-form__preview {
  max-width: 760px;
  line-height: var(--dv-leading-relaxed);
}

.relation-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-top: var(--dv-space-1);
  border-top: var(--dv-border-width) solid var(--ui-border);
}

.relation-heading h3 {
  margin: var(--dv-space-3) 0 var(--dv-space-1);
  font-size: var(--dv-text-md);
}

.calendar-form__upload {
  display: grid;
  gap: var(--dv-space-2);
  padding: var(--dv-space-4);
  background: var(--ui-bg-muted);
}

.calendar-form__upload > span {
  color: var(--ui-text-muted);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
}

.calendar-form__upload > p {
  margin: 0;
  overflow-wrap: anywhere;
}

.calendar-form__upload > div {
  display: flex;
  flex-wrap: wrap;
  gap: var(--dv-space-2);
  align-items: center;
}

.calendar-form__upload label,
.calendar-form__file-button {
  width: fit-content;
}

.calendar-form__upload label > span,
.calendar-form__file-button > span {
  display: block;
  padding: var(--dv-space-2) var(--dv-space-3);
  color: var(--dv-text-inverse);
  background: var(--ui-primary);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  cursor: pointer;
}

.calendar-form__upload input,
.calendar-form__file-button input {
  position: absolute;
  inline-size: 1px;
  block-size: 1px;
  opacity: 0;
}

.calendar-form__object-name {
  overflow-wrap: anywhere;
  font-size: var(--dv-text-xs);
}

.relation-list {
  display: grid;
  gap: var(--dv-space-2);
}

.relation-list > div {
  display: grid;
  grid-template-columns: minmax(190px, 1fr) minmax(160px, 1fr) 90px auto;
  gap: var(--dv-space-2);
  align-items: center;
}

.calendar-form__body > footer {
  display: flex;
  gap: var(--dv-space-6);
  align-items: center;
  justify-content: space-between;
  padding: var(--dv-space-6) var(--dv-space-8);
  background: var(--ui-bg-muted);
}

.calendar-form__body > footer p {
  margin: 0;
  color: var(--ui-text-muted);
  font-size: var(--dv-text-xs);
}

.form-actions {
  display: flex;
  gap: var(--dv-space-2);
  flex-shrink: 0;
}

@media (max-width: 800px) {


  .calendar-form__body > section {
    grid-template-columns: 1fr;
  }

  .relation-list > div {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 560px) {
  .calendar-form {
    padding-inline: var(--dv-space-3);
  }

  .calendar-form__body > section {
    padding: var(--dv-space-6) var(--dv-space-4);
  }

  .field-grid {
    grid-template-columns: 1fr;
  }

  .calendar-form__body > footer {
    align-items: stretch;
    flex-direction: column;
  }
}
</style>
