<script setup lang="ts">
import { provideUnsavedChangesRegistry } from '@dosvit/admin-forms/unsaved-changes'
import {
  type EconomicProfileAdminSection,
  type EconomicProfileSectionPayload,
  economicProfileSaveSectionInputSchema,
} from '@dosvit/contracts/economic-profile'
import { useDosvitContractClient } from '@dosvit/nuxt-orpc'
import { createVueSafeClientFacade } from '@dosvit/nuxt-orpc/vue-safe-client'
import {
  createError,
  navigateTo,
  useAsyncData,
  useHead,
  useRoute,
} from 'nuxt/app'
import { ref, watch } from 'vue'
import {
  categoryForSection,
  economicProfileNavigation,
  economicProfileSectionLabels,
  parseEconomicProfileSection,
} from '../../economic-profile-view'
import { useEconomicProfileClient } from '../../use-economic-profile-client'
import AdminEconomicProfileAssetsPanel from '../components/AdminEconomicProfileAssetsPanel.vue'
import AdminEconomicProfilePayloadEditor from '../components/AdminEconomicProfilePayloadEditor.vue'
import AdminPreservedFieldsPanel from '../components/AdminPreservedFieldsPanel.vue'

const route = useRoute()
const parsedSectionKey = parseEconomicProfileSection(route.params.section)

if (!parsedSectionKey) {
  throw createError({
    statusCode: 404,
    message: 'Секцію економічного профілю не знайдено',
  })
}
const sectionKey = parsedSectionKey

const client = useEconomicProfileClient()
const { geography: loadGeography } = createVueSafeClientFacade({
  geography: useDosvitContractClient().platform.geography,
})
const { data: initialData, error: loadError } = await useAsyncData(
  `economic-profile-admin:${sectionKey}`,
  async () => {
    const [section, geography] = await Promise.all([
      client.admin.getSection({ key: sectionKey }),
      loadGeography({}),
    ])
    return { section, geography }
  },
)

if (!initialData.value) {
  throw createError({
    statusCode: 503,
    message: 'Секція економічного профілю тимчасово недоступна',
    cause: loadError.value,
  })
}

const section = ref<EconomicProfileAdminSection>(initialData.value.section)
const territorialUnits = initialData.value.geography.territorialUnits
const draft = ref<EconomicProfileSectionPayload>(
  structuredClone(initialData.value.section.payload),
)
const unsavedChanges = provideUnsavedChangesRegistry()
const payloadDraft = unsavedChanges.register(
  'economic-profile-section-payload',
  draft,
)
const saving = ref(false)
const publishing = ref(false)
const saveError = ref('')
const savedMessage = ref('')
const validationMessages = ref<string[]>([])

const category = categoryForSection(sectionKey)
const categoryLabel =
  economicProfileNavigation.find((item) => item.key === category)?.label ??
  category
const hasChanges = payloadDraft.hasChanges

function errorMessage(cause: unknown): string {
  if (cause instanceof Error && /conflict/iu.test(cause.message)) {
    return 'Цю секцію вже змінили в іншій вкладці. Оновіть сторінку та перенесіть потрібні правки.'
  }
  if (cause instanceof Error && /forbidden|permission/iu.test(cause.message)) {
    return 'Недостатньо прав для цієї дії.'
  }
  return 'Зміни не збережено. Перевірте поля, вкладення та спробуйте ще раз.'
}

function acceptServerSection(updated: EconomicProfileAdminSection): void {
  section.value = updated
  draft.value = structuredClone(updated.payload)
  unsavedChanges.markSaved('economic-profile-section-payload')
}

async function save(): Promise<void> {
  validationMessages.value = []
  saveError.value = ''
  savedMessage.value = ''
  const parsed = economicProfileSaveSectionInputSchema.safeParse({
    key: sectionKey,
    payloadVersion: 1,
    expectedRevision: section.value.revision,
    payload: draft.value,
  })
  if (!parsed.success) {
    validationMessages.value = parsed.error.issues.map((issue) => {
      const path = issue.path.join('.')
      return path ? `${path}: ${issue.message}` : issue.message
    })
    return
  }

  saving.value = true
  try {
    acceptServerSection(await client.admin.saveSection(parsed.data))
    savedMessage.value = 'Секцію збережено.'
  } catch (cause) {
    saveError.value = errorMessage(cause)
  } finally {
    saving.value = false
  }
}

async function setVisibility(isVisible: boolean): Promise<void> {
  if (
    !isVisible &&
    !globalThis.confirm(
      'Приховати секцію з публічного профілю? Дані залишаться в адмініструванні.',
    )
  ) {
    return
  }
  publishing.value = true
  saveError.value = ''
  savedMessage.value = ''
  try {
    acceptAuxiliaryMutation(
      await client.admin.setSectionVisibility({
        key: sectionKey,
        isVisible,
        expectedRevision: section.value.revision,
      }),
    )
    savedMessage.value = isVisible
      ? 'Секцію опубліковано.'
      : 'Секцію приховано.'
  } catch (cause) {
    saveError.value = errorMessage(cause)
  } finally {
    publishing.value = false
  }
}

function acceptAuxiliaryMutation(updated: EconomicProfileAdminSection): void {
  const currentDraft = draft.value
  section.value = updated
  draft.value = currentDraft
}

watch(
  () => route.params.section,
  (nextSection) => {
    if (nextSection !== sectionKey) {
      void navigateTo('/economic-profile')
    }
  },
)

useHead({
  title: `${economicProfileSectionLabels[sectionKey]} · Економічний профіль`,
})
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy profile-section-editor">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <NuxtLink to="/economic-profile"><UIcon name="i-lucide-arrow-left" aria-hidden="true" /> Усі секції</NuxtLink>
        <p class="dv-page-header__eyebrow">{{ categoryLabel }} / {{ sectionKey }}</p>
        <h1 class="dv-page-header__title">{{ economicProfileSectionLabels[sectionKey] }}</h1>
      </div>
      <dl>
        <div>
          <dt>Стан</dt>
          <dd :class="{ visible: section.isVisible }">
            {{ section.isVisible ? 'Публічна' : 'Прихована' }}
          </dd>
        </div>
        <div>
          <dt>Оновлено</dt>
          <dd>
            {{
              new Intl.DateTimeFormat('uk-UA', {
                dateStyle: 'short',
                timeStyle: 'short',
                timeZone: 'Europe/Kyiv',
              }).format(new Date(section.updatedAt))
            }}
          </dd>
        </div>
      </dl>
    </header>

    <div class="dv-toolbar profile-section-editor__toolbar">
      <span :class="{ dirty: hasChanges }">
        {{ hasChanges ? 'Є незбережені зміни' : 'Усі зміни збережено' }}
      </span>
      <div>
        <UButton
          color="neutral"
          variant="soft"
          :loading="publishing"
          @click="setVisibility(!section.isVisible)"
        >
          {{ section.isVisible ? 'Приховати секцію' : 'Опублікувати секцію' }}
        </UButton>
        <UButton :loading="saving" :disabled="!hasChanges" @click="save">
          Зберегти зміст
        </UButton>
      </div>
    </div>

    <UAlert
      v-if="validationMessages.length"
      color="error"
      variant="subtle"
      title="Перевірте секцію"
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

    <div class="dv-layout profile-section-editor__layout">
      <section class="dv-form profile-section-editor__form" aria-label="Зміст секції">
        <AdminEconomicProfilePayloadEditor
          v-model="draft"
          :territorial-units="territorialUnits"
        />
      </section>

      <aside class="profile-section-editor__aside">
        <AdminPreservedFieldsPanel
          :payload="section.payload"
          :paths="section.preservedFieldPaths"
        />
        <AdminEconomicProfileAssetsPanel
          :section="section"
          @updated="acceptAuxiliaryMutation"
        />
      </aside>
    </div>
  </main>
</template>

<style scoped>





















.profile-section-editor__toolbar {
  display: flex;
  gap: var(--dv-space-5);
  align-items: center;
  justify-content: space-between;
  min-height: 62px;
  padding: var(--dv-space-3) var(--dv-space-4);
  border: var(--dv-border-width) solid var(--dv-border);
  background: var(--dv-surface);
}

.profile-section-editor__toolbar > span {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
}

.profile-section-editor__toolbar > span::before {
  display: inline-block;
  width: 7px;
  height: 7px;
  margin-right: var(--dv-space-2);
  background: var(--dv-text-muted);
  border-radius: 50%;
  content: '';
}

.profile-section-editor__toolbar > span.dirty {
  color: var(--dv-text);
}

.profile-section-editor__toolbar > span.dirty::before {
  background: var(--dv-warning);
}

.profile-section-editor__toolbar > div {
  display: flex;
  gap: var(--dv-space-2);
}





.profile-section-editor__form {
  min-width: 0;
  padding: var(--dv-space-6);
  border: var(--dv-border-width) solid var(--dv-border);
  background: var(--dv-surface);
}

.profile-section-editor__aside {
  display: grid;
  gap: var(--dv-space-4);
  position: sticky;
  top: var(--dv-space-4);
}

@media (max-width: 980px) {




  .profile-section-editor__aside {
    position: static;
  }
}

@media (max-width: 640px) {
  .profile-section-editor {
    width: min(100% - 24px, 1420px);
  }

  .profile-section-editor__hero,
  .profile-section-editor__toolbar {
    align-items: stretch;
    flex-direction: column;
  }





  .profile-section-editor__toolbar > div {
    flex-wrap: wrap;
  }

  .profile-section-editor__form {
    padding: var(--dv-space-4) var(--dv-space-3);
  }
}
</style>
