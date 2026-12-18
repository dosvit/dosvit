<script setup lang="ts">
import type {
  ServiceResponsibleWrite,
  ServiceSectionAdminDetail,
  ServiceSectionWrite,
} from '@dosvit/contracts/services'
import { serviceSectionWriteSchema } from '@dosvit/contracts/services'
import RichTextEditor from '@dosvit/rich-text/vue'
import { navigateTo, useAsyncData, useHead, useRoute } from 'nuxt/app'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'

import { servicesFeatureDefinition } from '../../../definition'
import {
  createEmptyServiceSection,
  serviceSectionDetailToWrite,
  usePersistedServicesFormIdentity,
} from '../../services-form'
import { servicesStatePresentation } from '../../services-view'
import { useServicesClient } from '../../use-services-client'
import ServicesAdminNav from '../components/ServicesAdminNav.vue'
import ServicesSectionIcon from '../components/ServicesSectionIcon.vue'

type ResponsibleKind = 'none' | ServiceResponsibleWrite['kind']

const route = useRoute()
const client = useServicesClient()
const routeSectionId =
  typeof route.params.sectionId === 'string' ? route.params.sectionId : null
const {
  id: persistedSectionId,
  isCreating,
  acceptRecord: acceptSectionIdentity,
} = usePersistedServicesFormIdentity(routeSectionId)

const { data: initialData, error: loadError } = await useAsyncData(
  `services-admin-section:${routeSectionId ?? 'new'}`,
  async () => {
    const [references, sections, section] = await Promise.all([
      client.admin.references({}),
      client.admin.sections.list({ page: 1, pageSize: 100 }),
      routeSectionId
        ? client.admin.sections.get({ id: routeSectionId })
        : Promise.resolve(null),
    ])
    return { references, sections: sections.items, section }
  },
)

const sectionRecord = ref<ServiceSectionAdminDetail | null>(
  initialData.value?.section ?? null,
)
const draft = ref<ServiceSectionWrite>(
  sectionRecord.value
    ? serviceSectionDetailToWrite(sectionRecord.value)
    : createEmptyServiceSection(),
)
const savedSnapshot = ref(JSON.stringify(draft.value))
const validationMessages = ref<string[]>([])
const saveError = ref('')
const savedMessage = ref('')
const saving = ref(false)
const mutating = ref(false)
const canEdit = computed(
  () => isCreating.value || sectionRecord.value?.state !== 'archived',
)
const hasChanges = computed(
  () => canEdit.value && JSON.stringify(draft.value) !== savedSnapshot.value,
)

const parentOptions = computed(() => [
  { label: 'Кореневий розділ', value: 'none' },
  ...(initialData.value?.sections ?? [])
    .filter(
      (section) =>
        section.parentId === null &&
        section.id !== routeSectionId &&
        section.state !== 'archived',
    )
    .map((section) => ({
      label: section.title,
      value: section.id,
    })),
])
const parentValue = computed({
  get: () => draft.value.parentId ?? 'none',
  set: (value: string) => {
    draft.value.parentId = value === 'none' ? null : value
    if (draft.value.parentId === null) {
      draft.value.iconKey ??= 1
    } else {
      draft.value.iconKey = null
    }
  },
})

const responsibleKind = computed<ResponsibleKind>({
  get: () => draft.value.responsible?.kind ?? 'none',
  set: (kind) => {
    if (kind === 'none') {
      draft.value.responsible = null
      return
    }
    draft.value.responsible =
      kind === 'enterprise'
        ? { kind, id: firstEnterpriseId.value }
        : { kind, id: firstCommunityUnitId.value }
  },
})
const firstCommunityUnitId = computed(
  () =>
    initialData.value?.references.communityStructureUnits[0]?.id ??
    (draft.value.responsible?.kind === 'community-structure-unit'
      ? draft.value.responsible.id
      : ''),
)
const firstEnterpriseId = computed(
  () =>
    initialData.value?.references.enterprises[0]?.id ??
    (draft.value.responsible?.kind === 'enterprise'
      ? draft.value.responsible.id
      : ''),
)
const responsibleId = computed({
  get: () => draft.value.responsible?.id ?? '',
  set: (id: string) => {
    const kind = responsibleKind.value
    draft.value.responsible =
      kind === 'community-structure-unit'
        ? { kind, id }
        : kind === 'enterprise'
          ? { kind, id }
          : null
  },
})
const communityUnitOptions = computed(() => {
  const options = (
    initialData.value?.references.communityStructureUnits ?? []
  ).map((unit) => ({ label: unit.label, value: unit.id }))
  const retained =
    draft.value.responsible?.kind === 'community-structure-unit'
      ? draft.value.responsible.id
      : null
  return retained && !options.some((option) => option.value === retained)
    ? [
        {
          label: 'Збережений підрозділ · залежність вимкнена',
          value: retained,
        },
        ...options,
      ]
    : options
})
const enterpriseOptions = computed(() => {
  const options = (initialData.value?.references.enterprises ?? []).map(
    (enterprise) => ({
      label: enterprise.title,
      value: enterprise.id,
    }),
  )
  const retained =
    draft.value.responsible?.kind === 'enterprise'
      ? draft.value.responsible.id
      : null
  return retained && !options.some((option) => option.value === retained)
    ? [
        {
          label: 'Збережене підприємство · залежність вимкнена',
          value: retained,
        },
        ...options,
      ]
    : options
})
const newsTagValue = computed({
  get: () => draft.value.newsTagId ?? 'none',
  set: (value: string) => {
    draft.value.newsTagId = value === 'none' ? null : value
  },
})
const documentTagValue = computed({
  get: () => draft.value.documentTagId ?? 'none',
  set: (value: string) => {
    draft.value.documentTagId = value === 'none' ? null : value
  },
})
const newsTagOptions = computed(() => [
  { label: 'Без пов’язаних новин', value: 'none' },
  ...(initialData.value?.references.newsTags ?? []).map((tag) => ({
    label: tag.label,
    value: tag.id,
  })),
  ...(draft.value.newsTagId &&
  !(initialData.value?.references.newsTags ?? []).some(
    (tag) => tag.id === draft.value.newsTagId,
  )
    ? [
        {
          label: 'Збережений тег · Новини вимкнено',
          value: draft.value.newsTagId,
        },
      ]
    : []),
])
const documentTagOptions = computed(() => [
  { label: 'Без пов’язаних документів', value: 'none' },
  ...(initialData.value?.references.documentTags ?? []).map((tag) => ({
    label: tag.title,
    value: tag.id,
  })),
  ...(draft.value.documentTagId &&
  !(initialData.value?.references.documentTags ?? []).some(
    (tag) => tag.id === draft.value.documentTagId,
  )
    ? [
        {
          label: 'Збережений тег · Документи вимкнено',
          value: draft.value.documentTagId,
        },
      ]
    : []),
])

function nullableId(value: string): string | null {
  return value.trim() ? value.trim() : null
}

function acceptSection(section: ServiceSectionAdminDetail): void {
  acceptSectionIdentity(section)
  sectionRecord.value = section
  draft.value = serviceSectionDetailToWrite(section)
  savedSnapshot.value = JSON.stringify(draft.value)
}

async function save(): Promise<void> {
  validationMessages.value = []
  saveError.value = ''
  savedMessage.value = ''
  const normalized: ServiceSectionWrite = {
    ...draft.value,
    responsible: draft.value.responsible
      ? {
          ...draft.value.responsible,
          id: nullableId(draft.value.responsible.id) ?? '',
        }
      : null,
  }
  const parsed = serviceSectionWriteSchema.safeParse(normalized)
  if (!parsed.success) {
    validationMessages.value = parsed.error.issues.map((issue) => {
      const path = issue.path.join('.')
      return path ? `${path}: ${issue.message}` : issue.message
    })
    return
  }
  saving.value = true
  try {
    const existingId = persistedSectionId.value
    const saved = existingId
      ? await client.admin.sections.update({
          id: existingId,
          data: parsed.data,
        })
      : await client.admin.sections.create(parsed.data)
    acceptSection(saved)
    savedMessage.value = 'Розділ збережено.'
    if (!existingId) {
      await navigateTo(`/services/sections/${saved.id}`)
    }
  } catch {
    saveError.value =
      'Розділ не збережено. Перевірте slug, ієрархію, посилання й права доступу.'
  } finally {
    saving.value = false
  }
}

async function mutateLifecycle(
  action: (id: string) => Promise<ServiceSectionAdminDetail>,
  success: string,
): Promise<void> {
  const id = persistedSectionId.value
  if (!id) {
    return
  }
  mutating.value = true
  saveError.value = ''
  savedMessage.value = ''
  try {
    acceptSection(await action(id))
    savedMessage.value = success
  } catch {
    saveError.value =
      'Стан не змінено. Перевірте дочірні розділи, послуги та права.'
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
  if (hasChanges.value) {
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
      ? 'Новий розділ послуг'
      : `${sectionRecord.value?.title ?? 'Розділ'} · Керування`,
})
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy section-form">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">{{ servicesFeatureDefinition.label }}</p>
        <h1 class="dv-page-header__title">{{ isCreating ? 'Новий розділ' : 'Редагування розділу' }}</h1>
        <span class="dv-page-header__lead">
          Ієрархія обмежена кореневим рівнем і одним рівнем підрозділів.
        </span>
      </div>
      <UButton
        to="/services/sections"
        color="neutral"
        variant="ghost"
        leading-icon="i-lucide-arrow-left"
      >
        До розділів
      </UButton>
    </header>

    <ServicesAdminNav />

    <UAlert
      v-if="loadError || !initialData"
      color="error"
      variant="subtle"
      title="Форму не завантажено"
      description="Не вдалося отримати розділ або залежні довідники."
    />

    <form
      v-else
      class="section-form__body"
      @submit.prevent="save"
    >
      <div class="dv-toolbar section-form__toolbar">
        <div>
          <UBadge
            v-if="sectionRecord"
            :color="servicesStatePresentation[sectionRecord.state].color"
            variant="subtle"
          >
            {{ servicesStatePresentation[sectionRecord.state].label }}
          </UBadge>
          <span :class="{ dirty: hasChanges }">
            {{ hasChanges ? 'Є незбережені зміни' : 'Зміни збережено' }}
          </span>
        </div>
        <div>
          <UButton
            v-if="sectionRecord?.state === 'draft'"
            type="button"
            color="success"
            variant="soft"
            :loading="mutating"
            @click="
              mutateLifecycle(
                (id) => client.admin.sections.publish({ id }),
                'Розділ опубліковано.',
              )
            "
          >
            Опублікувати
          </UButton>
          <UButton
            v-else-if="sectionRecord?.state === 'published'"
            type="button"
            color="warning"
            variant="soft"
            :loading="mutating"
            @click="
              mutateLifecycle(
                (id) => client.admin.sections.unpublish({ id }),
                'Розділ повернуто до чернеток.',
              )
            "
          >
            Зняти з публікації
          </UButton>
          <UButton
            v-else-if="sectionRecord?.state === 'archived'"
            type="button"
            color="neutral"
            variant="soft"
            :loading="mutating"
            @click="
              mutateLifecycle(
                (id) => client.admin.sections.restore({ id }),
                'Розділ відновлено як чернетку.',
              )
            "
          >
            Відновити
          </UButton>
          <UButton
            type="submit"
            :loading="saving"
            :disabled="!canEdit || !hasChanges"
          >
            Зберегти
          </UButton>
        </div>
      </div>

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

      <fieldset :disabled="!canEdit || saving" class="section-form__fieldset">
        <div class="dv-layout section-form__layout">
          <div class="section-form__main">
            <UCard>
              <template #header>
                <h2>Основні дані</h2>
              </template>
              <div class="dv-grid section-form__grid">
                <UFormField label="Назва" required>
                  <UInput v-model="draft.title" maxlength="300" />
                </UFormField>
                <UFormField label="Slug" required>
                  <UInput
                    v-model="draft.slug"
                    maxlength="300"
                    placeholder="administratyvni-posluhy"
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
                  label="Батьківський розділ"
                  description="Підрозділ не може мати власних дочірніх розділів."
                >
                  <USelect
                    v-model="parentValue"
                    :items="parentOptions"
                    value-key="value"
                  />
                </UFormField>
              </div>
            </UCard>

            <UCard v-if="draft.parentId === null">
              <template #header>
                <div>
                  <h2>Ілюстрація напряму</h2>
                  <p>Оберіть одну з 15 впізнаваних ілюстрацій каталогу.</p>
                </div>
              </template>
              <div class="section-form__icons" role="radiogroup">
                <button
                  v-for="icon in 15"
                  :key="icon"
                  type="button"
                  :class="{ selected: draft.iconKey === icon }"
                  role="radio"
                  :aria-checked="draft.iconKey === icon"
                  :aria-label="`Ілюстрація ${icon}`"
                  @click="draft.iconKey = icon"
                >
                  <ServicesSectionIcon :icon-key="icon" size="small" />
                  <span>{{ icon }}</span>
                </button>
              </div>
            </UCard>

            <UCard>
              <template #header>
                <div>
                  <h2>Вступ розділу</h2>
                  <p>Коротке пояснення перед переліком послуг.</p>
                </div>
              </template>
              <RichTextEditor v-model="draft.welcome" />
            </UCard>
          </div>

          <aside class="section-form__aside">
            <UCard>
              <template #header>
                <h2>Відповідальна сторона</h2>
              </template>
              <div class="section-form__stack">
                <UFormField label="Тип">
                  <USelect
                    v-model="responsibleKind"
                    :items="[
                      { label: 'Не вказано', value: 'none' },
                      {
                        label: 'Структурний підрозділ',
                        value: 'community-structure-unit',
                      },
                      {
                        label: 'Підприємство або установа',
                        value: 'enterprise',
                      },
                    ]"
                    value-key="value"
                  />
                </UFormField>
                <UFormField
                  v-if="responsibleKind === 'community-structure-unit'"
                  label="Підрозділ"
                >
                  <USelect
                    v-model="responsibleId"
                    :items="communityUnitOptions"
                    value-key="value"
                  />
                  <p
                    v-if="
                      !initialData.references.dependencies
                        .communityStructureEnabled
                    "
                    class="section-form__dependency"
                  >
                    «Структура громади» вимкнена. Наявне посилання можна
                    зберегти, але нове призначити не можна.
                  </p>
                </UFormField>
                <UFormField
                  v-if="responsibleKind === 'enterprise'"
                  label="Підприємство"
                >
                  <USelect
                    v-model="responsibleId"
                    :items="enterpriseOptions"
                    value-key="value"
                  />
                  <p
                    v-if="
                      !initialData.references.dependencies
                        .enterprisesRegistryEnabled
                    "
                    class="section-form__dependency"
                  >
                    «Реєстр підприємств» вимкнено. Нові посилання недоступні.
                  </p>
                </UFormField>
              </div>
            </UCard>

            <UCard>
              <template #header>
                <h2>Пов’язаний вміст</h2>
              </template>
              <div class="section-form__stack">
                <UFormField label="Тег новин">
                  <USelect
                    v-model="newsTagValue"
                    :items="newsTagOptions"
                    value-key="value"
                  />
                  <p
                    v-if="!initialData.references.dependencies.newsEnabled"
                    class="section-form__dependency"
                  >
                    «Новини» вимкнено. Публічна добірка буде порожньою.
                  </p>
                </UFormField>
                <UFormField label="Тег документів">
                  <USelect
                    v-model="documentTagValue"
                    :items="documentTagOptions"
                    value-key="value"
                  />
                  <p
                    v-if="
                      !initialData.references.dependencies.documentsEnabled
                    "
                    class="section-form__dependency"
                  >
                    «Документи» вимкнено. Публічна добірка буде порожньою.
                  </p>
                </UFormField>
              </div>
            </UCard>
          </aside>
        </div>
      </fieldset>
    </form>
  </main>
</template>

<style scoped>
.section-form__body {
  display: grid;
  gap: var(--dv-space-3);
}

.section-form__toolbar {
  display: flex;
  gap: var(--dv-space-5);
  align-items: center;
  justify-content: space-between;
  min-height: 62px;
  padding: var(--dv-space-3) var(--dv-space-4);
  background: var(--dv-surface-sunken);
  border: var(--dv-border-width) solid var(--dv-border);
}

.section-form__toolbar > div {
  display: flex;
  gap: var(--dv-space-2);
  align-items: center;
  flex-wrap: wrap;
}

/* Direct child only: Vue stamps this component's scope id on the root element
   of every child component, so a bare `span` rule also repainted the state
   badge and dropped its ink to muted grey on its own tint. */
.section-form__toolbar > div > span {
  color: var(--dv-text-subtle);
  font-size: var(--dv-text-xs);
}

.section-form__toolbar > div > span.dirty {
  color: color-mix(in oklab, var(--dv-warning) 74%, var(--dv-text));
  font-weight: var(--dv-weight-bold);
}



.section-form__fieldset {
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}



.section-form__main,
.section-form__aside,
.section-form__stack {
  display: grid;
  gap: var(--dv-space-4);
}

.section-form h2,
.section-form :deep([data-slot='header']) p {
  margin: 0;
}

.section-form h2 {
  font-size: var(--dv-text-md);
}

.section-form :deep([data-slot='header']) p {
  margin-top: var(--dv-space-1);
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
}

.section-form__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--dv-space-4);
}

.section-form__icons {
  display: grid;
  grid-template-columns: repeat(5, minmax(58px, 1fr));
  gap: var(--dv-space-2);
}

.section-form__icons button {
  display: grid;
  gap: var(--dv-space-1);
  place-items: center;
  padding: var(--dv-space-2);
  color: var(--dv-text-muted);
  background: var(--dv-surface);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: var(--dv-radius-sm);
  cursor: pointer;
}

.section-form__icons button:hover,
.section-form__icons button.selected {
  color: var(--dv-accent);
  border-color: var(--dv-accent);
  box-shadow: 0 0 0 2px color-mix(in oklab, var(--dv-accent) 22%, transparent);
}


.section-form__icons button > span {
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
}

.section-form__dependency {
  margin: var(--dv-space-2) 0 0;
  padding: var(--dv-space-2) var(--dv-space-2);
  color: var(--dv-text);
  background: var(--dv-warning-soft);
  border-left: 3px solid var(--dv-warning);
  font-size: var(--dv-text-xs);
  line-height: var(--dv-leading-snug);
}

@media (max-width: 980px) {


  .section-form__aside {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 680px) {
  .section-form {
    width: min(100% - 24px, 1420px);
  }

  .section-form__heading,
  .section-form__toolbar {
    align-items: start;
    flex-direction: column;
  }

  .section-form__grid,
  .section-form__aside {
    grid-template-columns: 1fr;
  }

  .section-form__icons {
    grid-template-columns: repeat(3, minmax(58px, 1fr));
  }
}
</style>
