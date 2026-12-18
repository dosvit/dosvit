<script setup lang="ts">
import { useUnsavedChanges } from '@dosvit/admin-forms/unsaved-changes'
import type { TiptapManagedDocument } from '@dosvit/contracts/rich-text'
import RichTextEditor from '@dosvit/rich-text/vue'
import { useAsyncData, useHead } from 'nuxt/app'
import { ref, watch } from 'vue'
import { formatDiscussionDate } from '../../public-discussions-view'
import { usePublicDiscussionsClient } from '../../use-public-discussions-client'
import PublicDiscussionsAdminNav from '../components/PublicDiscussionsAdminNav.vue'

const client = usePublicDiscussionsClient()
const { data, error, refresh } = await useAsyncData(
  'public-discussions-admin-settings',
  () => client.admin.settings.get({}),
)
const about = ref<TiptapManagedDocument>({ type: 'doc', content: [] })
const saving = ref(false)
const saveError = ref('')
const saved = ref(false)
const { markSaved } = useUnsavedChanges(about)

watch(
  data,
  (value) => {
    if (value) {
      about.value = structuredClone(value.about)
      markSaved()
    }
  },
  { immediate: true },
)

async function save(): Promise<void> {
  if (!data.value) return
  saving.value = true
  saveError.value = ''
  saved.value = false
  try {
    await client.admin.settings.update({
      expectedRevision: data.value.revision,
      data: { about: about.value },
    })
    await refresh()
    markSaved()
    saved.value = true
  } catch {
    saveError.value =
      'Опис не збережено. Можливо, його вже змінив інший редактор — оновіть сторінку.'
  } finally {
    saving.value = false
  }
}

useHead({ title: 'Про розділ · Громадські обговорення' })
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy discussion-settings">
    <header class="dv-page-header">
      <div class="dv-page-header__text"><p class="dv-page-header__eyebrow">Налаштування</p><h1 class="dv-page-header__title">Про розділ</h1></div>
      <NuxtLink to="/public-discussions">
        <UIcon name="i-lucide-arrow-left" aria-hidden="true" />
        До матеріалів
      </NuxtLink>
    </header>
    <PublicDiscussionsAdminNav />

    <p v-if="error" class="dv-notice" role="alert">
      Налаштування не завантажено. Перевірте доступ до розділу.
    </p>
    <form v-else-if="data" @submit.prevent="save">
      <section>
        <header>
          <div><span>Публічний вступ</span><h2>Поясніть мешканцям правила участі</h2></div>
          <small>Оновлено {{ formatDiscussionDate(data.updatedAt) }}</small>
        </header>
        <p>
          Цей текст відображається на головній сторінці обговорень. Напишіть,
          хто може долучатися, як опрацьовуються пропозиції та де шукати результати.
        </p>
        <RichTextEditor
          v-model="about"
          managed-images
          :upload-image="client.uploadObject"
        />
      </section>
      <footer>
        <p v-if="saveError" class="dv-notice" role="alert">{{ saveError }}</p>
        <p v-if="saved" class="dv-notice is-success" role="status">Зміни збережено.</p>
        <button type="submit" :disabled="saving">{{ saving ? 'Зберігаємо…' : 'Зберегти опис' }}</button>
      </footer>
    </form>
  </main>
</template>

<style scoped>

.discussion-settings > header,
.discussion-settings form section > header,
.discussion-settings form > footer {
  display: flex;
  align-items: end;
  justify-content: space-between;
  gap: var(--dv-space-4);
}

.discussion-settings > header p {
  margin: 0;
  color: var(--dv-text);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.discussion-settings h1 {
  margin: var(--dv-space-1) 0 0;
  color: var(--dv-text);
  font-size: var(--dv-title-page);
}

.discussion-settings > header a {
  color: var(--dv-text);
  font-weight: var(--dv-weight-bold);
  text-decoration: none;
}

.discussion-settings form {
  display: grid;
  gap: var(--dv-space-4);
}

.discussion-settings form section {
  display: grid;
  gap: var(--dv-space-5);
  padding: var(--dv-section-gap);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: 1rem;
  background: var(--dv-surface);
}

.discussion-settings form section header span {
  color: var(--dv-text);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  text-transform: uppercase;
}

.discussion-settings h2 {
  margin: var(--dv-space-1) 0 0;
  color: var(--dv-text);
}

.discussion-settings form section > p,
.discussion-settings small {
  color: var(--dv-text-muted);
  line-height: var(--dv-leading-normal);
}

.discussion-settings form > footer {
  align-items: center;
}

.discussion-settings button {
  margin-left: auto;
  padding: var(--dv-space-3) var(--dv-space-4);
  border: 0;
  border-radius: 0.65rem;
  color: var(--dv-text-inverse);
  background: var(--dv-surface-inverse);
  font: inherit;
  font-weight: var(--dv-weight-bold);
  cursor: pointer;
}

.discussion-settings button:disabled {
  cursor: wait;
  opacity: 0.6;
}





@media (max-width: 40rem) {
  .discussion-settings > header,
  .discussion-settings form section > header,
  .discussion-settings form > footer {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>
