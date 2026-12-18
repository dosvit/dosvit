<script setup lang="ts">
import {
  createUnsavedChangesBoundary,
  useUnsavedChanges,
} from '@dosvit/admin-forms/unsaved-changes'
import type {
  GenderEqualitySectionKey,
  GenderEqualityTagOption,
} from '@dosvit/contracts/gender-equality'
import type { TiptapDocument } from '@dosvit/contracts/rich-text'
import RichTextEditor from '@dosvit/rich-text/vue'
import { useAsyncData, useHead } from 'nuxt/app'
import { computed, ref, watch } from 'vue'

import { useGenderEqualityClient } from '../../use-gender-equality-client'

const client = useGenderEqualityClient()
const selectedKey = ref<GenderEqualitySectionKey>('what-is-gender-equality')
const body = ref<TiptapDocument>({ type: 'doc', content: [] })
const isPublished = ref(false)
const noTagValue = 'none'
const newsTagId = ref(noTagValue)
const documentsTagId = ref(noTagValue)
const savingSection = ref(false)
const savingSettings = ref(false)
const notice = ref('')

const sectionBoundary = createUnsavedChangesBoundary(() => ({
  body: body.value,
  isPublished: isPublished.value,
}))
const settingsBoundary = createUnsavedChangesBoundary(() => ({
  newsTagId: newsTagId.value,
  documentsTagId: documentsTagId.value,
}))
const { markSaved: markSectionSaved } = sectionBoundary
const { markSaved: markSettingsSaved } = settingsBoundary
useUnsavedChanges(() => ({
  section: sectionBoundary.hasChanges.value,
  settings: settingsBoundary.hasChanges.value,
}))

const { data, error, pending, refresh } = await useAsyncData(
  'gender-equality-admin-overview',
  () => client.admin.overview({}),
)
const selectedSection = computed(() =>
  data.value?.sections.find((section) => section.key === selectedKey.value),
)

watch(
  selectedSection,
  (section) => {
    if (!section) return
    body.value = structuredClone(section.body)
    isPublished.value = section.isPublished
    markSectionSaved()
  },
  { immediate: true },
)
watch(
  () => data.value?.settings,
  (settings) => {
    if (!settings) return
    newsTagId.value = settings.newsTagId ?? noTagValue
    documentsTagId.value = settings.documentsTagId ?? noTagValue
    markSettingsSaved()
  },
  { immediate: true },
)

const tagItems = (
  tags: readonly GenderEqualityTagOption[],
): readonly { label: string; value: string }[] => [
  { label: 'Не пов’язувати', value: noTagValue },
  ...tags.map((tag) => ({
    label: `${tag.label}${tag.isActive ? '' : ' · неактивна'}`,
    value: tag.id,
  })),
]
const newsTagItems = computed(() => tagItems(data.value?.newsTags ?? []))
const documentTagItems = computed(() =>
  tagItems(data.value?.documentTags ?? []),
)

const selectSection = (key: GenderEqualitySectionKey): void => {
  if (key === selectedKey.value || !sectionBoundary.canLeave()) return
  selectedKey.value = key
  notice.value = ''
}

const saveSection = async (): Promise<void> => {
  const section = selectedSection.value
  if (!section) return
  savingSection.value = true
  notice.value = ''
  try {
    const updated = await client.admin.updateSection({
      key: selectedKey.value,
      body: body.value,
      isPublished: isPublished.value,
      expectedRevision: section.revision,
    })
    if (data.value) {
      data.value = {
        ...data.value,
        sections: data.value.sections.map((item) =>
          item.key === updated.key ? updated : item,
        ),
      }
    }
    body.value = structuredClone(updated.body)
    isPublished.value = updated.isPublished
    markSectionSaved()
    notice.value = 'Матеріал збережено.'
  } catch {
    notice.value =
      'Матеріал змінився або не зберігся. Оновіть сторінку, перевірте дані й повторіть.'
  } finally {
    savingSection.value = false
  }
}

const saveSettings = async (): Promise<void> => {
  const settings = data.value?.settings
  if (!settings) return
  savingSettings.value = true
  notice.value = ''
  try {
    const updated = await client.admin.updateSettings({
      newsTagId: newsTagId.value === noTagValue ? null : newsTagId.value,
      documentsTagId:
        documentsTagId.value === noTagValue ? null : documentsTagId.value,
      expectedRevision: settings.revision,
    })
    if (data.value) data.value = { ...data.value, settings: updated }
    newsTagId.value = updated.newsTagId ?? noTagValue
    documentsTagId.value = updated.documentsTagId ?? noTagValue
    markSettingsSaved()
    notice.value = 'Зв’язки з матеріалами збережено.'
  } catch {
    notice.value =
      'Налаштування змінилися або позначки вже немає. Оновіть сторінку й перевірте дані.'
  } finally {
    savingSettings.value = false
  }
}

useHead({ title: 'Гендерна рівність · Керування' })
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy gender-admin">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">Редакційний модуль</p>
        <h1 class="dv-page-header__title">Гендерна рівність</h1>
      </div>
      <NuxtLink to="/gender-equality" target="_blank">
        Публічна сторінка
        <UIcon name="i-lucide-external-link" aria-hidden="true" />
      </NuxtLink>
    </header>

    <p v-if="pending" class="dv-state">Завантажуємо матеріали…</p>
    <section v-else-if="error" class="dv-state" role="alert">
      <h2>Дані не завантажено</h2>
      <UButton type="button" @click="refresh()">Повторити</UButton>
    </section>
    <template v-else-if="data">
      <section class="gender-admin__workspace">
        <aside>
          <header>
            <span>Фіксована структура</span>
            <strong>10 матеріалів</strong>
          </header>
          <ol>
            <li v-for="(section, index) in data.sections" :key="section.key">
              <button
                type="button"
                :class="{ active: selectedKey === section.key }"
                @click="selectSection(section.key)"
              >
                <b>{{ String(index + 1).padStart(2, '0') }}</b>
                <span>{{ section.title }}</span>
                <i :class="{ published: section.isPublished }">
                  {{ section.isPublished ? 'Оприлюднено' : 'Приховано' }}
                </i>
              </button>
            </li>
          </ol>
        </aside>

        <form
          v-if="selectedSection"
          class="gender-admin__editor"
          @submit.prevent="saveSection"
        >
          <header>
            <div>
              <p>Матеріал розділу</p>
              <h2>{{ selectedSection.title }}</h2>
            </div>
            <label>
              <input v-model="isPublished" type="checkbox" />
              <span>Показувати на сайті</span>
            </label>
          </header>
          <RichTextEditor v-model="body" />
          <footer>
            <UButton type="submit" :loading="savingSection">
              Зберегти матеріал
            </UButton>
          </footer>
        </form>
      </section>

      <form class="gender-admin__settings" @submit.prevent="saveSettings">
        <header>
          <div>
            <p>Добірки з інших модулів</p>
            <h2>Пов’язані новини й документи</h2>
          </div>
        </header>
        <div class="gender-admin__settings-grid">
          <UFormField label="Позначка новин">
            <USelect
              v-model="newsTagId"
              value-key="value"
              :items="newsTagItems"
              :disabled="!data.dependencies.newsEnabled"
            />
            <template v-if="!data.dependencies.newsEnabled" #hint>
              Модуль «Новини» вимкнено. Збережений зв’язок не видаляється.
            </template>
          </UFormField>
          <UFormField label="Позначка документів">
            <USelect
              v-model="documentsTagId"
              value-key="value"
              :items="documentTagItems"
              :disabled="!data.dependencies.documentsEnabled"
            />
            <template v-if="!data.dependencies.documentsEnabled" #hint>
              Модуль «Документи» вимкнено. Збережений зв’язок не видаляється.
            </template>
          </UFormField>
        </div>
        <footer>
          <UButton type="submit" :loading="savingSettings">
            Зберегти зв’язки
          </UButton>
        </footer>
      </form>

      <p class="dv-notice" aria-live="polite">{{ notice }}</p>
    </template>
  </main>
</template>

<style scoped>

.gender-admin__hero p,
.gender-admin__editor header p,
.gender-admin__settings header p {
  margin: 0;
  color: var(--dv-accent);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}


.gender-admin__workspace {
  display: grid;
  grid-template-columns: minmax(17rem, 0.7fr) minmax(0, 2fr);
  min-height: 42rem;
  border: var(--dv-border-width) solid var(--dv-border);
}
.gender-admin__workspace aside {
  background: var(--dv-surface-sunken);
  border-right: var(--dv-border-width) solid var(--dv-border);
}
.gender-admin__workspace aside > header {
  display: flex;
  justify-content: space-between;
  padding: var(--dv-space-4);
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
}
.gender-admin__workspace ol {
  margin: 0;
  padding: 0;
  list-style: none;
}
.gender-admin__workspace li {
  border-top: var(--dv-border-width) solid var(--dv-border);
}
.gender-admin__workspace li button {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: var(--dv-space-2) var(--dv-space-3);
  width: 100%;
  padding: var(--dv-space-3) var(--dv-space-4);
  border: 0;
  color: inherit;
  background: transparent;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.gender-admin__workspace li button:hover,
.gender-admin__workspace li button.active {
  background: var(--dv-surface);
  box-shadow: inset 5px 0 var(--dv-accent);
}
.gender-admin__workspace li b {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-2xs);
}
.gender-admin__workspace li span {
  font-size: var(--dv-text-sm);
  font-weight: var(--dv-weight-bold);
  line-height: var(--dv-leading-snug);
}
.gender-admin__workspace li i {
  grid-column: 2;
  color: var(--dv-text-muted);
  font-size: var(--dv-text-2xs);
  font-style: normal;
}
.gender-admin__workspace li i.published {
  color: var(--dv-text);
}
.gender-admin__editor {
  display: grid;
  grid-template-rows: auto 1fr auto;
  gap: var(--dv-space-5);
  min-width: 0;
  padding: clamp(1rem, 3vw, 2rem);
}
.gender-admin__editor > header,
.gender-admin__settings > header {
  display: flex;
  justify-content: space-between;
  gap: var(--dv-space-4);
  align-items: start;
}
.gender-admin__editor h2,
.gender-admin__settings h2 {
  max-width: 48rem;
  margin: var(--dv-space-1) 0 0;
  font-size: var(--dv-title-section);
  line-height: var(--dv-leading-tight);
  letter-spacing: var(--dv-tracking-tight);
  overflow-wrap: anywhere;
}
.gender-admin__editor header label {
  display: flex;
  gap: var(--dv-space-2);
  align-items: center;
  min-width: max-content;
  padding: var(--dv-space-3);
  background: var(--dv-surface-sunken);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
}
.gender-admin__editor footer,
.gender-admin__settings footer {
  display: flex;
  gap: var(--dv-space-4);
  align-items: center;
}
.gender-admin__editor footer span,
.gender-admin__settings > header > span {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
}
.gender-admin__settings {
  display: grid;
  gap: var(--dv-space-5);
  padding: clamp(1rem, 3vw, 2rem);
  border: var(--dv-border-width) solid var(--dv-border);
}
.gender-admin__settings-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--dv-space-4);
}


@media (max-width: 58rem) {
  .gender-admin__workspace {
    grid-template-columns: 1fr;
  }
  .gender-admin__workspace aside {
    max-height: 22rem;
    overflow: auto;
    border-right: 0;
    border-bottom: var(--dv-border-width) solid var(--dv-border);
  }
  .gender-admin__settings-grid {
    grid-template-columns: 1fr;
  }
}
@media (max-width: 38rem) {
  .gender-admin__hero,
  .gender-admin__editor > header,
  .gender-admin__settings > header {
    flex-direction: column;
    align-items: start;
  }
}
</style>
