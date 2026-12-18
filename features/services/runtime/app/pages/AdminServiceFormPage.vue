<script setup lang="ts">
// This explicit form owns every persisted Services field; no metadata form layer.

import type {
  CitizenServiceAdminDetail,
  CitizenServiceWrite,
  ServiceOwnedLinkWrite,
  ServiceRateWrite,
  ServiceTemplateWrite,
} from '@dosvit/contracts/services'
import { citizenServiceWriteSchema } from '@dosvit/contracts/services'
import type { ReadyStoredObject } from '@dosvit/contracts/stored-objects'
import {
  maximumStoredObjectUploadBytes,
  storedObjectUploadMediaTypes,
} from '@dosvit/contracts/stored-objects'
import RichTextEditor from '@dosvit/rich-text/vue'
import { navigateTo, useAsyncData, useHead, useRoute } from 'nuxt/app'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'

import { servicesFeatureDefinition } from '../../../definition'
import {
  citizenServiceDetailToWrite,
  createEmptyCitizenService,
  hasDormantInternalServiceContent,
  usePersistedServicesFormIdentity,
} from '../../services-form'
import {
  formatServicesFileSize,
  servicesStatePresentation,
} from '../../services-view'
import { useServicesClient } from '../../use-services-client'
import ServicesAdminNav from '../components/ServicesAdminNav.vue'

type OrderedCollection =
  | CitizenServiceWrite['onlineLinks']
  | CitizenServiceWrite['regulatoryLinks']
  | CitizenServiceWrite['rates']
  | CitizenServiceWrite['templates']

const route = useRoute()
const client = useServicesClient()
const routeServiceId =
  typeof route.params.serviceId === 'string' ? route.params.serviceId : null
const {
  id: persistedServiceId,
  isCreating,
  acceptRecord: acceptServiceIdentity,
} = usePersistedServicesFormIdentity(routeServiceId)

const { data: initialData, error: loadError } = await useAsyncData(
  `services-admin-item:${routeServiceId ?? 'new'}`,
  async () => {
    const [references, sections, item] = await Promise.all([
      client.admin.references({}),
      client.admin.sections.list({ page: 1, pageSize: 100 }),
      routeServiceId
        ? client.admin.items.get({ id: routeServiceId })
        : Promise.resolve(null),
    ])
    return { references, sections: sections.items, item }
  },
)

const itemRecord = ref<CitizenServiceAdminDetail | null>(
  initialData.value?.item ?? null,
)
const firstSectionId =
  initialData.value?.sections.find((section) => section.state !== 'archived')
    ?.id ?? ''
const draft = ref<CitizenServiceWrite>(
  itemRecord.value
    ? citizenServiceDetailToWrite(itemRecord.value)
    : createEmptyCitizenService(firstSectionId),
)
const savedSnapshot = ref(JSON.stringify(draft.value))
const validationMessages = ref<string[]>([])
const saveError = ref('')
const savedMessage = ref('')
const saving = ref(false)
const mutating = ref(false)
const uploading = ref(false)
const uploadProgress = ref({ complete: 0, total: 0 })
const uploadErrors = ref<string[]>([])
const uploadedObjects = ref<Record<string, ReadyStoredObject>>({})
const uploadAccept = storedObjectUploadMediaTypes.join(',')
const canEdit = computed(
  () => isCreating.value || itemRecord.value?.state !== 'archived',
)
const hasChanges = computed(
  () => canEdit.value && JSON.stringify(draft.value) !== savedSnapshot.value,
)
const dormantContentWarning = computed(
  () =>
    draft.value.kind === 'external' &&
    hasDormantInternalServiceContent(draft.value),
)

const sectionOptions = computed(() =>
  (initialData.value?.sections ?? [])
    .filter(
      (section) =>
        section.state !== 'archived' ||
        section.id === itemRecord.value?.section.id,
    )
    .map((section) => ({
      label: `${section.parentId ? '↳ ' : ''}${section.title}${
        section.state === 'published' ? '' : ' · не опубліковано'
      }`,
      value: section.id,
    })),
)
const providerOptions = computed(
  () => initialData.value?.references.enterprises ?? [],
)
const documentOptions = computed(
  () => initialData.value?.references.documents ?? [],
)

function nullableText(value: string | null): string | null {
  const normalized = value?.trim() ?? ''
  return normalized.length ? normalized : null
}

function addOnlineLink(): void {
  const link: ServiceOwnedLinkWrite = {
    title: '',
    url: '',
    sortOrder: draft.value.onlineLinks.length * 10,
  }
  draft.value.onlineLinks.push(link)
}

function addRegulatoryLink(): void {
  const link: ServiceOwnedLinkWrite = {
    title: '',
    url: '',
    sortOrder: draft.value.regulatoryLinks.length * 10,
  }
  draft.value.regulatoryLinks.push(link)
}

function addRate(): void {
  const rate: ServiceRateWrite = {
    title: '',
    unit: '',
    rateText: '',
    note: null,
    sortOrder: draft.value.rates.length * 10,
  }
  draft.value.rates.push(rate)
}

function removeAt(collection: OrderedCollection, index: number): void {
  collection.splice(index, 1)
}

function moveAt(
  collection: OrderedCollection,
  index: number,
  direction: -1 | 1,
): void {
  const next = index + direction
  if (next < 0 || next >= collection.length) {
    return
  }
  const item = collection[index]
  const neighbor = collection[next]
  if (!item || !neighbor) {
    return
  }
  collection[index] = neighbor
  collection[next] = item
  collection.forEach((entry, order) => {
    entry.sortOrder = order * 10
  })
}

function toggleId(
  collection:
    | 'providerIds'
    | 'relatedDocumentIds'
    | 'rateRegulationDocumentIds',
  id: string,
  checked: boolean,
): void {
  const values = draft.value[collection]
  draft.value[collection] = checked
    ? [...new Set([...values, id])]
    : values.filter((candidate) => candidate !== id)
}

function objectForTemplate(template: ServiceTemplateWrite): {
  readonly originalName: string
  readonly sizeBytes: number
  readonly state: string
} | null {
  const uploaded = uploadedObjects.value[template.objectId]
  if (uploaded) {
    return uploaded
  }
  return (
    itemRecord.value?.templates.find(
      (candidate) =>
        candidate.id === template.id ||
        candidate.objectId === template.objectId,
    )?.object ?? null
  )
}

async function uploadTemplates(event: Event): Promise<void> {
  const input = event.target
  if (!(input instanceof HTMLInputElement) || !input.files?.length) {
    return
  }
  const files = [...input.files]
  input.value = ''
  uploadErrors.value = []

  if (files.length > 10) {
    uploadErrors.value = [
      'За один раз можна завантажити не більше десяти файлів.',
    ]
    return
  }
  if (draft.value.templates.length + files.length > 24) {
    uploadErrors.value = [
      'До однієї послуги можна прикріпити не більше 24 шаблонів.',
    ]
    return
  }
  const totalBytes = files.reduce((total, file) => total + file.size, 0)
  if (totalBytes > maximumStoredObjectUploadBytes) {
    uploadErrors.value = [
      `Сумарний розмір вибраних файлів не може перевищувати ${formatServicesFileSize(maximumStoredObjectUploadBytes)}.`,
    ]
    return
  }

  uploading.value = true
  uploadProgress.value = { complete: 0, total: files.length }
  for (const file of files) {
    const mediaType = file.type.split(';', 1)[0]?.trim().toLowerCase()
    if (
      file.size < 1 ||
      file.size > maximumStoredObjectUploadBytes ||
      !storedObjectUploadMediaTypes.some((type) => type === mediaType)
    ) {
      uploadErrors.value.push(
        `«${file.name}»: тип або розмір не підтримується.`,
      )
      uploadProgress.value.complete += 1
      continue
    }
    try {
      const object = await client.uploadTemplate(file)
      uploadedObjects.value = {
        ...uploadedObjects.value,
        [object.id]: object,
      }
      const template: ServiceTemplateWrite = {
        objectId: object.id,
        title: object.originalName,
        sortOrder: draft.value.templates.length * 10,
      }
      draft.value.templates.push(template)
    } catch {
      uploadErrors.value.push(
        `«${file.name}» не завантажено. Його можна вибрати повторно.`,
      )
    } finally {
      uploadProgress.value.complete += 1
    }
  }
  uploading.value = false
}

function normalizedDraft(): CitizenServiceWrite {
  return {
    ...draft.value,
    slug: nullableText(draft.value.slug),
    externalUrl: nullableText(draft.value.externalUrl),
    serviceTerm: nullableText(draft.value.serviceTerm),
    resultText: nullableText(draft.value.resultText),
    mapUrl: nullableText(draft.value.mapUrl),
    onlineLinks: draft.value.onlineLinks.map((link) => ({
      ...link,
      title: link.title.trim(),
      url: link.url.trim(),
    })),
    regulatoryLinks: draft.value.regulatoryLinks.map((link) => ({
      ...link,
      title: link.title.trim(),
      url: link.url.trim(),
    })),
    rates: draft.value.rates.map((rate) => ({
      ...rate,
      title: rate.title.trim(),
      unit: rate.unit.trim(),
      rateText: rate.rateText.trim(),
      note: nullableText(rate.note),
    })),
    templates: draft.value.templates.map((template) => ({
      ...template,
      title: nullableText(template.title),
    })),
  }
}

function acceptItem(item: CitizenServiceAdminDetail): void {
  acceptServiceIdentity(item)
  itemRecord.value = item
  draft.value = citizenServiceDetailToWrite(item)
  uploadedObjects.value = {}
  savedSnapshot.value = JSON.stringify(draft.value)
}

async function save(): Promise<void> {
  validationMessages.value = []
  saveError.value = ''
  savedMessage.value = ''
  const parsed = citizenServiceWriteSchema.safeParse(normalizedDraft())
  if (!parsed.success) {
    validationMessages.value = parsed.error.issues.map((issue) => {
      const path = issue.path.join('.')
      return path ? `${path}: ${issue.message}` : issue.message
    })
    return
  }
  saving.value = true
  try {
    const existingId = persistedServiceId.value
    const saved = existingId
      ? await client.admin.items.update({
          id: existingId,
          data: parsed.data,
        })
      : await client.admin.items.create(parsed.data)
    acceptItem(saved)
    savedMessage.value = 'Послугу збережено.'
    if (!existingId) {
      await navigateTo(`/services/${saved.id}`)
    }
  } catch {
    saveError.value =
      'Послугу не збережено. Перевірте slug, посилання, шаблони, залежності та права.'
  } finally {
    saving.value = false
  }
}

async function mutateLifecycle(
  action: (id: string) => Promise<CitizenServiceAdminDetail>,
  success: string,
): Promise<void> {
  const id = persistedServiceId.value
  if (!id) {
    return
  }
  mutating.value = true
  saveError.value = ''
  savedMessage.value = ''
  try {
    acceptItem(await action(id))
    savedMessage.value = success
  } catch {
    saveError.value =
      'Стан не змінено. Перевірте публікацію розділу, slug, файли та права.'
  } finally {
    mutating.value = false
  }
}

function shouldLeave(): boolean {
  return (
    !hasChanges.value ||
    globalThis.confirm('Є незбережені зміни. Залишити сторінку без збереження?')
  )
}

function beforeUnload(event: BeforeUnloadEvent): void {
  if (hasChanges.value || uploading.value) {
    event.preventDefault()
  }
}

onBeforeRouteLeave(() => shouldLeave())
onMounted(() => globalThis.addEventListener('beforeunload', beforeUnload))
onBeforeUnmount(() =>
  globalThis.removeEventListener('beforeunload', beforeUnload),
)

useHead({
  title: () =>
    isCreating.value
      ? 'Нова послуга'
      : `${itemRecord.value?.title ?? 'Послуга'} · Керування`,
})
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy service-form">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">{{ servicesFeatureDefinition.label }}</p>
        <h1 class="dv-page-header__title">{{ isCreating ? 'Нова послуга' : 'Редагування послуги' }}</h1>
        <span class="dv-page-header__lead">
          Явні поля для внутрішньої інструкції або зовнішнього сервісу.
        </span>
      </div>
      <UButton
        to="/services"
        color="neutral"
        variant="ghost"
        leading-icon="i-lucide-arrow-left"
      >
        До переліку
      </UButton>
    </header>

    <ServicesAdminNav />

    <UAlert
      v-if="loadError || !initialData"
      color="error"
      variant="subtle"
      title="Форму не завантажено"
      description="Не вдалося отримати послугу, розділи або довідники."
    />

    <form v-else class="service-form__body" @submit.prevent="save">
      <div class="dv-toolbar service-form__toolbar">
        <div>
          <UBadge
            v-if="itemRecord"
            :color="servicesStatePresentation[itemRecord.state].color"
            variant="subtle"
          >
            {{ servicesStatePresentation[itemRecord.state].label }}
          </UBadge>
          <span :class="{ dirty: hasChanges }">
            {{ hasChanges ? 'Є незбережені зміни' : 'Зміни збережено' }}
          </span>
        </div>
        <div>
          <UButton
            v-if="itemRecord?.state === 'draft'"
            type="button"
            color="success"
            variant="soft"
            :loading="mutating"
            @click="
              mutateLifecycle(
                (id) => client.admin.items.publish({ id }),
                'Послугу опубліковано.',
              )
            "
          >
            Опублікувати
          </UButton>
          <UButton
            v-else-if="itemRecord?.state === 'published'"
            type="button"
            color="warning"
            variant="soft"
            :loading="mutating"
            @click="
              mutateLifecycle(
                (id) => client.admin.items.unpublish({ id }),
                'Послугу повернуто до чернеток.',
              )
            "
          >
            Зняти з публікації
          </UButton>
          <UButton
            v-else-if="itemRecord?.state === 'archived'"
            type="button"
            color="neutral"
            variant="soft"
            :loading="mutating"
            @click="
              mutateLifecycle(
                (id) => client.admin.items.restore({ id }),
                'Послугу відновлено як чернетку.',
              )
            "
          >
            Відновити
          </UButton>
          <UButton
            type="submit"
            :loading="saving"
            :disabled="!canEdit || !hasChanges || uploading"
          >
            Зберегти
          </UButton>
        </div>
      </div>

      <UAlert
        v-if="dormantContentWarning"
        color="warning"
        variant="subtle"
        title="Внутрішній вміст збережено"
        description="Після перемикання на зовнішню послугу інструкції, тарифи, шаблони й пов’язані записи залишаються в чернетці, але не публікуються. Очистіть їх вручну, якщо вони більше не потрібні."
      />
      <UAlert
        v-if="validationMessages.length"
        color="error"
        variant="subtle"
        title="Перевірте поля"
        :description="validationMessages.join(' ')"
      />
      <UAlert
        v-if="saveError"
        color="error"
        variant="subtle"
        title="Дію не виконано"
        :description="saveError"
      />
      <p v-if="savedMessage" class="dv-notice is-success" role="status">
        {{ savedMessage }}
      </p>

      <fieldset
        :disabled="!canEdit || saving"
        class="service-form__fieldset"
      >
        <div class="dv-layout service-form__layout">
          <div class="service-form__main">
            <UCard>
              <template #header>
                <h2>Основні дані</h2>
              </template>
              <div class="dv-grid service-form__grid">
                <UFormField label="Назва" required class="span-two">
                  <UInput v-model="draft.title" maxlength="150" />
                </UFormField>
                <UFormField label="Тип" required>
                  <USelect
                    v-model="draft.kind"
                    :items="[
                      { label: 'Внутрішня інструкція', value: 'internal' },
                      { label: 'Зовнішній сервіс', value: 'external' },
                    ]"
                    value-key="value"
                  />
                </UFormField>
                <UFormField label="Розділ" required>
                  <USelect
                    v-model="draft.sectionId"
                    :items="sectionOptions"
                    value-key="value"
                  />
                </UFormField>
                <UFormField label="Позиція">
                  <UInput
                    v-model.number="draft.sortOrder"
                    type="number"
                    min="0"
                    max="1000000"
                  />
                </UFormField>
                <UFormField
                  v-if="draft.kind === 'internal'"
                  label="Slug"
                  required
                >
                  <UInput
                    v-model="draft.slug"
                    maxlength="300"
                    placeholder="otrymaty-dovidku"
                  />
                </UFormField>
                <UFormField
                  v-else
                  label="Зовнішня адреса"
                  required
                  class="span-two"
                >
                  <UInput
                    v-model="draft.externalUrl"
                    type="url"
                    maxlength="2048"
                    placeholder="https://service.gov.ua/start"
                  />
                </UFormField>
              </div>
            </UCard>

            <template v-if="draft.kind === 'internal'">
              <UCard>
                <template #header>
                  <div>
                    <h2>Опис послуги</h2>
                    <p>Короткий зміст на початку публічної сторінки.</p>
                  </div>
                </template>
                <RichTextEditor v-model="draft.body" />
              </UCard>

              <UCard>
                <template #header>
                  <div>
                    <h2>Як отримати послугу</h2>
                    <p>Послідовність дій, умови та очікуваний результат.</p>
                  </div>
                </template>
                <RichTextEditor v-model="draft.instructions" />
                <div class="dv-grid service-form__grid service-form__after-editor">
                  <UFormField label="Строк надання">
                    <UInput
                      v-model="draft.serviceTerm"
                      maxlength="300"
                      placeholder="До 10 робочих днів"
                    />
                  </UFormField>
                  <UFormField label="Результат">
                    <UInput
                      v-model="draft.resultText"
                      maxlength="300"
                      placeholder="Електронний витяг"
                    />
                  </UFormField>
                </div>
              </UCard>

              <UCard>
                <template #header>
                  <div>
                    <h2>Підстави для відмови</h2>
                    <p>Окремий розкривний блок на публічній сторінці.</p>
                  </div>
                </template>
                <RichTextEditor v-model="draft.refusal" />
              </UCard>

              <UCard>
                <template #header>
                  <div class="service-form__card-heading">
                    <div>
                      <h2>Послуги онлайн</h2>
                      <p>До 24 впорядкованих зовнішніх посилань.</p>
                    </div>
                    <UButton
                      type="button"
                      color="neutral"
                      variant="soft"
                      size="sm"
                      :disabled="draft.onlineLinks.length >= 24"
                      @click="addOnlineLink"
                    >
                      Додати посилання
                    </UButton>
                  </div>
                </template>
                <div
                  v-if="draft.onlineLinks.length"
                  class="service-form__repeaters"
                >
                  <div
                    v-for="(link, index) in draft.onlineLinks"
                    :key="link.id ?? `new-online-${index}`"
                    class="service-form__repeater"
                  >
                    <span>{{ index + 1 }}</span>
                    <div>
                      <UFormField label="Назва">
                        <UInput v-model="link.title" maxlength="300" />
                      </UFormField>
                      <UFormField label="Адреса">
                        <UInput
                          v-model="link.url"
                          type="url"
                          maxlength="2048"
                        />
                      </UFormField>
                      <UFormField label="Позиція">
                        <UInput
                          v-model.number="link.sortOrder"
                          type="number"
                          min="0"
                        />
                      </UFormField>
                    </div>
                    <div class="service-form__repeater-actions">
                      <UButton
                        type="button"
                        color="neutral"
                        variant="ghost"
                        size="xs"
                        :disabled="index === 0"
                        aria-label="Перемістити посилання вище"
                        @click="moveAt(draft.onlineLinks, index, -1)"
                      >
                        <UIcon name="i-lucide-arrow-up" aria-hidden="true" />
                      </UButton>
                      <UButton
                        type="button"
                        color="neutral"
                        variant="ghost"
                        size="xs"
                        :disabled="index === draft.onlineLinks.length - 1"
                        aria-label="Перемістити посилання нижче"
                        @click="moveAt(draft.onlineLinks, index, 1)"
                      >
                        <UIcon name="i-lucide-arrow-down" aria-hidden="true" />
                      </UButton>
                      <UButton
                        type="button"
                        color="error"
                        variant="ghost"
                        size="xs"
                        @click="removeAt(draft.onlineLinks, index)"
                      >
                        Видалити
                      </UButton>
                    </div>
                  </div>
                </div>
                <p v-else class="dv-empty">
                  Онлайн-посилань немає.
                </p>
              </UCard>

              <UCard>
                <template #header>
                  <div class="service-form__card-heading">
                    <div>
                      <h2>Тарифи</h2>
                      <p>
                        Текст тарифу публікується дослівно, без автоматичного
                        додавання валюти.
                      </p>
                    </div>
                    <UButton
                      type="button"
                      color="neutral"
                      variant="soft"
                      size="sm"
                      :disabled="draft.rates.length >= 100"
                      @click="addRate"
                    >
                      Додати тариф
                    </UButton>
                  </div>
                </template>
                <div
                  v-if="draft.rates.length"
                  class="service-form__repeaters"
                >
                  <div
                    v-for="(rate, index) in draft.rates"
                    :key="rate.id ?? `new-rate-${index}`"
                    class="service-form__repeater service-form__repeater--rate"
                  >
                    <span>{{ index + 1 }}</span>
                    <div>
                      <UFormField label="Назва">
                        <UInput v-model="rate.title" maxlength="300" />
                      </UFormField>
                      <UFormField label="Одиниця">
                        <UInput v-model="rate.unit" maxlength="100" />
                      </UFormField>
                      <UFormField label="Тариф">
                        <UInput v-model="rate.rateText" maxlength="300" />
                      </UFormField>
                      <UFormField label="Примітка">
                        <UInput v-model="rate.note" maxlength="500" />
                      </UFormField>
                      <UFormField label="Позиція">
                        <UInput
                          v-model.number="rate.sortOrder"
                          type="number"
                          min="0"
                        />
                      </UFormField>
                    </div>
                    <div class="service-form__repeater-actions">
                      <UButton
                        type="button"
                        aria-label="Перемістити тариф вище"
                        color="neutral"
                        icon="i-lucide-arrow-up"
                        variant="ghost"
                        size="xs"
                        :disabled="index === 0"
                        @click="moveAt(draft.rates, index, -1)"
                      />
                      <UButton
                        type="button"
                        aria-label="Перемістити тариф нижче"
                        color="neutral"
                        icon="i-lucide-arrow-down"
                        variant="ghost"
                        size="xs"
                        :disabled="index === draft.rates.length - 1"
                        @click="moveAt(draft.rates, index, 1)"
                      />
                      <UButton
                        type="button"
                        color="error"
                        variant="ghost"
                        size="xs"
                        @click="removeAt(draft.rates, index)"
                      >
                        Видалити
                      </UButton>
                    </div>
                  </div>
                </div>
                <p v-else class="dv-empty">
                  Тарифів немає.
                </p>
              </UCard>

              <UCard>
                <template #header>
                  <div>
                    <h2>Форми та шаблони</h2>
                    <p>
                      До 24 файлів. За один вибір — до 10 файлів і
                      {{ formatServicesFileSize(maximumStoredObjectUploadBytes) }}
                      сумарно.
                    </p>
                  </div>
                </template>
                <label class="dv-dropzone service-form__upload">
                  <input
                    type="file"
                    multiple
                    :accept="uploadAccept"
                    :disabled="uploading || draft.templates.length >= 24"
                    @change="uploadTemplates"
                  />
                  <span>
                    {{
                      uploading
                        ? `Завантажено ${uploadProgress.complete} з ${uploadProgress.total}`
                        : 'Вибрати файли'
                    }}
                  </span>
                </label>
                <progress
                  v-if="uploading"
                  :value="uploadProgress.complete"
                  :max="uploadProgress.total"
                >
                  {{ uploadProgress.complete }} / {{ uploadProgress.total }}
                </progress>
                <UAlert
                  v-if="uploadErrors.length"
                  color="error"
                  variant="subtle"
                  title="Не всі файли завантажено"
                  :description="uploadErrors.join(' ')"
                />
                <div
                  v-if="draft.templates.length"
                  class="service-form__templates"
                >
                  <article
                    v-for="(template, index) in draft.templates"
                    :key="template.id ?? template.objectId"
                  >
                    <span aria-hidden="true"><UIcon name="i-lucide-file-down" /></span>
                    <div>
                      <strong>
                        {{
                          objectForTemplate(template)?.originalName ??
                          template.objectId
                        }}
                      </strong>
                      <small>
                        {{
                          objectForTemplate(template)
                            ? formatServicesFileSize(
                                objectForTemplate(template)?.sizeBytes ?? 0,
                              )
                            : 'Збережений об’єкт'
                        }}
                      </small>
                      <UInput
                        v-model="template.title"
                        maxlength="300"
                        placeholder="Публічна назва файла"
                      />
                    </div>
                    <div class="service-form__repeater-actions">
                      <UButton
                        type="button"
                        aria-label="Перемістити шаблон вище"
                        color="neutral"
                        icon="i-lucide-arrow-up"
                        variant="ghost"
                        size="xs"
                        :disabled="index === 0"
                        @click="moveAt(draft.templates, index, -1)"
                      />
                      <UButton
                        type="button"
                        aria-label="Перемістити шаблон нижче"
                        color="neutral"
                        icon="i-lucide-arrow-down"
                        variant="ghost"
                        size="xs"
                        :disabled="index === draft.templates.length - 1"
                        @click="moveAt(draft.templates, index, 1)"
                      />
                      <UButton
                        type="button"
                        color="error"
                        variant="ghost"
                        size="xs"
                        @click="removeAt(draft.templates, index)"
                      >
                        Видалити
                      </UButton>
                    </div>
                  </article>
                </div>
              </UCard>

              <UCard>
                <template #header>
                  <div class="service-form__card-heading">
                    <div>
                      <h2>Нормативні посилання</h2>
                      <p>Зовнішні акти та довідкові матеріали.</p>
                    </div>
                    <UButton
                      type="button"
                      color="neutral"
                      variant="soft"
                      size="sm"
                      :disabled="draft.regulatoryLinks.length >= 100"
                      @click="addRegulatoryLink"
                    >
                      Додати посилання
                    </UButton>
                  </div>
                </template>
                <div
                  v-if="draft.regulatoryLinks.length"
                  class="service-form__repeaters"
                >
                  <div
                    v-for="(link, index) in draft.regulatoryLinks"
                    :key="link.id ?? `new-regulation-${index}`"
                    class="service-form__repeater"
                  >
                    <span>{{ index + 1 }}</span>
                    <div>
                      <UFormField label="Назва">
                        <UInput v-model="link.title" maxlength="300" />
                      </UFormField>
                      <UFormField label="Адреса">
                        <UInput
                          v-model="link.url"
                          type="url"
                          maxlength="2048"
                        />
                      </UFormField>
                      <UFormField label="Позиція">
                        <UInput
                          v-model.number="link.sortOrder"
                          type="number"
                          min="0"
                        />
                      </UFormField>
                    </div>
                    <div class="service-form__repeater-actions">
                      <UButton
                        type="button"
                        aria-label="Перемістити нормативне посилання вище"
                        color="neutral"
                        icon="i-lucide-arrow-up"
                        variant="ghost"
                        size="xs"
                        :disabled="index === 0"
                        @click="moveAt(draft.regulatoryLinks, index, -1)"
                      />
                      <UButton
                        type="button"
                        aria-label="Перемістити нормативне посилання нижче"
                        color="neutral"
                        icon="i-lucide-arrow-down"
                        variant="ghost"
                        size="xs"
                        :disabled="
                          index === draft.regulatoryLinks.length - 1
                        "
                        @click="moveAt(draft.regulatoryLinks, index, 1)"
                      />
                      <UButton
                        type="button"
                        color="error"
                        variant="ghost"
                        size="xs"
                        @click="removeAt(draft.regulatoryLinks, index)"
                      >
                        Видалити
                      </UButton>
                    </div>
                  </div>
                </div>
                <p v-else class="dv-empty">
                  Нормативних посилань немає.
                </p>
              </UCard>
            </template>
          </div>

          <aside class="service-form__aside">
            <template v-if="draft.kind === 'internal'">
              <UCard>
                <template #header>
                  <h2>Надавачі</h2>
                </template>
                <p
                  v-if="
                    !initialData.references.dependencies
                      .enterprisesRegistryEnabled
                  "
                  class="service-form__dependency"
                >
                  «Реєстр підприємств» вимкнено. Наявні зв’язки можна
                  зберегти, але нові надавачі недоступні.
                </p>
                <div
                  v-else-if="providerOptions.length"
                  class="service-form__checks"
                >
                  <label
                    v-for="provider in providerOptions"
                    :key="provider.id"
                  >
                    <input
                      type="checkbox"
                      :checked="draft.providerIds.includes(provider.id)"
                      @change="
                        toggleId(
                          'providerIds',
                          provider.id,
                          ($event.target as HTMLInputElement).checked,
                        )
                      "
                    />
                    <span>
                      <strong>{{ provider.title }}</strong>
                      <small>{{ provider.status }}</small>
                    </span>
                  </label>
                </div>
                <p v-else class="dv-empty">
                  Активних надавачів немає.
                </p>
                <UFormField
                  label="Посилання на мапу"
                  class="service-form__map-url"
                >
                  <UInput
                    v-model="draft.mapUrl"
                    type="url"
                    maxlength="2048"
                  />
                </UFormField>
              </UCard>

              <UCard>
                <template #header>
                  <h2>Пов’язані документи</h2>
                </template>
                <p
                  v-if="!initialData.references.dependencies.documentsEnabled"
                  class="service-form__dependency"
                >
                  «Документи» вимкнено. Наявні зв’язки зберігаються, але нові
                  документи вибрати не можна.
                </p>
                <template v-else>
                  <h3>Регулюють тариф</h3>
                  <div class="service-form__checks">
                    <label
                      v-for="document in documentOptions"
                      :key="`rate-${document.id}`"
                    >
                      <input
                        type="checkbox"
                        :checked="
                          draft.rateRegulationDocumentIds.includes(
                            document.id,
                          )
                        "
                        @change="
                          toggleId(
                            'rateRegulationDocumentIds',
                            document.id,
                            ($event.target as HTMLInputElement).checked,
                          )
                        "
                      />
                      <span>
                        <strong>{{ document.title }}</strong>
                        <small>{{ document.type.title }}</small>
                      </span>
                    </label>
                  </div>
                  <h3>Інші пов’язані</h3>
                  <div class="service-form__checks">
                    <label
                      v-for="document in documentOptions"
                      :key="`related-${document.id}`"
                    >
                      <input
                        type="checkbox"
                        :checked="
                          draft.relatedDocumentIds.includes(document.id)
                        "
                        @change="
                          toggleId(
                            'relatedDocumentIds',
                            document.id,
                            ($event.target as HTMLInputElement).checked,
                          )
                        "
                      />
                      <span>
                        <strong>{{ document.title }}</strong>
                        <small>{{ document.type.title }}</small>
                      </span>
                    </label>
                  </div>
                </template>
              </UCard>
            </template>

            <UCard>
              <template #header>
                <h2>Підказка щодо типу</h2>
              </template>
              <p class="dv-hint service-form__hint">
                <template v-if="draft.kind === 'internal'">
                  Внутрішня послуга має власну публічну сторінку з
                  інструкціями, тарифами, файлами та надавачами.
                </template>
                <template v-else>
                  Зовнішня послуга веде користувача безпосередньо на вказану
                  HTTP(S)-адресу. Внутрішні поля не публікуються.
                </template>
              </p>
            </UCard>
          </aside>
        </div>
      </fieldset>
    </form>
  </main>
</template>

<style scoped>
.service-form__body {
  display: grid;
  gap: var(--dv-space-3);
}

.service-form__toolbar {
  display: flex;
  gap: var(--dv-space-5);
  align-items: center;
  justify-content: space-between;
  min-height: 62px;
  padding: var(--dv-space-3) var(--dv-space-4);
  background: var(--dv-surface-sunken);
  border: var(--dv-border-width) solid var(--dv-border);
}

.service-form__toolbar > div {
  display: flex;
  gap: var(--dv-space-2);
  align-items: center;
  flex-wrap: wrap;
}

/* Direct child only: Vue stamps this component's scope id on the root element
   of every child component, so a bare `span` rule also repainted the state
   badge and dropped its ink to muted grey on its own tint. */
.service-form__toolbar > div > span {
  color: var(--dv-text-subtle);
  font-size: var(--dv-text-xs);
}

.service-form__toolbar > div > span.dirty {
  color: color-mix(in oklab, var(--dv-warning) 74%, var(--dv-text));
  font-weight: var(--dv-weight-bold);
}



.service-form__fieldset {
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}



.service-form__main,
.service-form__aside {
  display: grid;
  gap: var(--dv-space-4);
}

.service-form h2,
.service-form :deep([data-slot='header']) p {
  margin: 0;
}

.service-form h2 {
  font-size: var(--dv-text-md);
}

.service-form :deep([data-slot='header']) p {
  margin-top: var(--dv-space-1);
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
}

.service-form__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--dv-space-4);
}

.service-form__grid .span-two {
  grid-column: 1 / -1;
}

.service-form__after-editor {
  margin-top: var(--dv-space-4);
  padding-top: var(--dv-space-4);
  border-top: var(--dv-border-width) solid var(--dv-border);
}

.service-form__card-heading {
  display: flex;
  gap: var(--dv-space-4);
  align-items: start;
  justify-content: space-between;
}

.service-form__repeaters {
  display: grid;
  gap: var(--dv-space-2);
}

.service-form__repeater {
  display: grid;
  grid-template-columns: 30px minmax(0, 1fr) auto;
  gap: var(--dv-space-3);
  align-items: start;
  padding: var(--dv-space-3);
  background: var(--dv-surface);
  border: var(--dv-border-width) solid var(--dv-border);
}

.service-form__repeater > span {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  color: var(--dv-text-inverse);
  background: var(--dv-surface-inverse);
  border-radius: 50%;
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
}

/*
 * The repeater sits in the narrow main column beside the providers panel, so
 * fixed column floors overflowed it; the fields wrap onto new rows instead.
 */
.service-form__repeater > div:nth-child(2) {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 9rem), 1fr));
  gap: var(--dv-space-3);
}

.service-form__repeater-actions {
  display: flex;
  gap: var(--dv-space-1);
  align-items: center;
  flex-wrap: wrap;
}



.service-form__upload {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 82px;
  padding: var(--dv-space-4);
  color: var(--dv-text-subtle);
  background: var(--dv-surface);
  border: 1px dashed var(--dv-border-strong);
  cursor: pointer;
}

.service-form__upload input {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  opacity: 0;
}

.service-form__upload span {
  font-size: var(--dv-text-sm);
  font-weight: var(--dv-weight-bold);
}

.service-form progress {
  width: 100%;
  height: 8px;
  margin-top: var(--dv-space-2);
  accent-color: var(--dv-accent);
}

.service-form__templates {
  display: grid;
  gap: var(--dv-space-2);
  margin-top: var(--dv-space-4);
}

.service-form__templates article {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: var(--dv-space-3);
  align-items: center;
  padding: var(--dv-space-3);
  border: var(--dv-border-width) solid var(--dv-border);
}

.service-form__templates article > span {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  color: var(--dv-text-inverse);
  background: var(--dv-accent);
}

.service-form__templates article > div:nth-child(2) {
  display: grid;
  gap: var(--dv-space-1);
}

.service-form__templates small {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-2xs);
}

.service-form__templates :deep(input) {
  margin-top: var(--dv-space-1);
}

.service-form__dependency {
  margin: 0 0 var(--dv-space-3);
  padding: var(--dv-space-2) var(--dv-space-3);
  color: var(--dv-text);
  background: var(--dv-warning-soft);
  border-left: 3px solid var(--dv-warning);
  font-size: var(--dv-text-xs);
  line-height: var(--dv-leading-snug);
}

.service-form__checks {
  display: grid;
  gap: var(--dv-space-2);
  max-height: 320px;
  overflow-y: auto;
}

.service-form__checks label {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: var(--dv-space-2);
  align-items: start;
  padding: var(--dv-space-2) var(--dv-space-2);
  border: var(--dv-border-width) solid var(--dv-border);
  cursor: pointer;
}

.service-form__checks label:hover {
  background: var(--dv-surface);
}

.service-form__checks input {
  margin-top: var(--dv-space-1);
  accent-color: var(--dv-accent);
}

.service-form__checks span {
  display: grid;
  gap: 2px;
}

.service-form__checks strong {
  font-size: var(--dv-text-xs);
  line-height: var(--dv-leading-snug);
}

.service-form__checks small {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-2xs);
}

.service-form__aside h3 {
  margin: var(--dv-space-4) 0 var(--dv-space-2);
  /* A hardcoded grey that lands at 4.27:1 on the aside's tint. */
  color: var(--dv-text-subtle);
  font-size: var(--dv-text-2xs);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.service-form__map-url {
  margin-top: var(--dv-space-4);
}

.service-form__hint {
  margin: 0;
  color: var(--dv-text-muted);
  font-size: var(--dv-text-sm);
  line-height: var(--dv-leading-normal);
}

@media (max-width: 1150px) {


  .service-form__aside {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 850px) {
  .service-form__repeater > div:nth-child(2),
  .service-form__repeater--rate > div:nth-child(2) {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 680px) {
  .service-form {
    width: min(100% - 24px, 1480px);
  }

  .service-form__heading,
  .service-form__toolbar,
  .service-form__card-heading {
    align-items: start;
    flex-direction: column;
  }

  .service-form__grid,
  .service-form__aside {
    grid-template-columns: 1fr;
  }

  .service-form__grid .span-two {
    grid-column: auto;
  }

  .service-form__repeater,
  .service-form__templates article {
    grid-template-columns: 1fr;
  }
}
</style>
