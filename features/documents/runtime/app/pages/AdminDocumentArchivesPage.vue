<script setup lang="ts">
import type { DocumentLifecycleState } from '@dosvit/contracts/documents'
import { useAsyncData } from 'nuxt/app'
import { ref } from 'vue'

import { useDocumentsClient } from '../../use-documents-client'

const client = useDocumentsClient()
const mutatingId = ref<string | null>(null)
const mutationError = ref('')
const {
  data: archives,
  error,
  pending,
  refresh,
} = await useAsyncData('documents-admin-archives', () =>
  client.admin.archives.list({}),
)

const stateLabel: Record<DocumentLifecycleState, string> = {
  draft: 'Чернетка',
  published: 'Опубліковано',
  archived: 'Архівовано',
}

async function transition(
  id: string,
  action: 'publish' | 'unpublish' | 'archive' | 'restore',
): Promise<void> {
  mutatingId.value = id
  mutationError.value = ''
  try {
    await client.admin.archives[action]({ id })
    await refresh()
  } catch {
    mutationError.value =
      'Дію не виконано. Для публікації всі файли мають бути готовими.'
  } finally {
    mutatingId.value = null
  }
}
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy document-admin-page">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">Документи / архіви</p>
        <h1 class="dv-page-header__title">Архівні фонди</h1>
        <span class="dv-page-header__lead">Окремі добірки файлів із власною адресою та порядком.</span>
      </div>
      <div class="dv-page-header__aside document-admin-page__actions">
        <UButton to="/documents" color="neutral" variant="soft">Документи</UButton>
        <UButton to="/documents/archives/new">Створити архів</UButton>
      </div>
    </header>

    <UAlert
      v-if="error"
      color="error"
      title="Архіви недоступні"
      description="Перевірте доступ і повторіть."
    />
    <UAlert
      v-if="mutationError"
      color="error"
      title="Дію не виконано"
      :description="mutationError"
    />

    <UCard>
      <div v-if="pending && !archives" aria-live="polite">Завантажуємо архіви…</div>
      <div v-else-if="archives?.length" class="dv-table-scroll table-scroll">
        <table>
          <thead>
            <tr>
              <th>Архів</th>
              <th>Рік</th>
              <th>Файли</th>
              <th>Стан</th>
              <th><span class="sr-only">Дії</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="archive in archives" :key="archive.id">
              <td>
                <NuxtLink :to="`/documents/archives/${archive.slug}`">
                  {{ archive.title }}
                </NuxtLink>
                <small>/{{ archive.slug }}</small>
              </td>
              <td>{{ archive.year ?? '—' }}</td>
              <td>{{ archive.fileCount }}</td>
              <td>{{ stateLabel[archive.state] }}</td>
              <td>
                <div class="dv-actions document-admin-page__row-actions">
                  <UButton
                    v-if="archive.state === 'draft'"
                    size="xs"
                    :loading="mutatingId === archive.id"
                    @click="transition(archive.id, 'publish')"
                  >Опублікувати</UButton>
                  <UButton
                    v-if="archive.state === 'published'"
                    size="xs"
                    color="neutral"
                    variant="soft"
                    :loading="mutatingId === archive.id"
                    @click="transition(archive.id, 'unpublish')"
                  >У чернетки</UButton>
                  <UButton
                    v-if="archive.state !== 'archived'"
                    size="xs"
                    color="warning"
                    variant="soft"
                    :loading="mutatingId === archive.id"
                    @click="transition(archive.id, 'archive')"
                  >Архівувати</UButton>
                  <UButton
                    v-else
                    size="xs"
                    color="neutral"
                    variant="soft"
                    :loading="mutatingId === archive.id"
                    @click="transition(archive.id, 'restore')"
                  >Відновити</UButton>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <UAlert
        v-else
        color="neutral"
        title="Архівів ще немає"
        description="Створіть першу файлову добірку."
      />
    </UCard>
  </main>
</template>

<style scoped>
header { display: flex; gap: var(--dv-space-6); align-items: end; justify-content: space-between; }
header p, header h1 { margin: 0; }
header span, td small { display: block; color: var(--ui-text-muted); }
.document-admin-page__actions, .document-admin-page__row-actions { display: flex; gap: var(--dv-space-2); flex-wrap: wrap; }
.table-scroll { overflow-x: auto; }
table { width: 100%; border-collapse: collapse; }
th, td { padding: var(--dv-space-3); text-align: left; border-bottom: var(--dv-border-width) solid var(--ui-border); }
@media (max-width: 720px) { header { align-items: stretch; flex-direction: column; } }
</style>
