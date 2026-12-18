<script setup lang="ts">
import { ukrainianPlural } from '@dosvit/localization'
import { useAsyncData, useRoute } from 'nuxt/app'
import { ref } from 'vue'
import { formatPetitionDateTime } from '../../petitions-view'
import { usePetitionsClient } from '../../use-petitions-client'
import PetitionsAdminNav from '../components/PetitionsAdminNav.vue'

const client = usePetitionsClient()
const signerForms = {
  one: 'підписант',
  few: 'підписанти',
  many: 'підписантів',
} as const
const route = useRoute()
const petitionId =
  typeof route.params.petitionId === 'string' ? route.params.petitionId : ''
const query = ref('')
const page = ref(1)
const actionError = ref('')
const exportingFormat = ref<'csv' | 'xlsx' | null>(null)
const exportResult = ref<{
  readonly download: {
    readonly url: string
    readonly filename: string
    readonly expiresAt: string
  }
  readonly rowCount: number
} | null>(null)
const { data, error, pending, refresh } = await useAsyncData(
  `petitions-admin-signers:${petitionId}`,
  async () => {
    const [petition, signers] = await Promise.all([
      client.admin.get({ id: petitionId }),
      client.admin.signers.list({
        petitionId,
        query: query.value.trim(),
        page: page.value,
        pageSize: 50,
      }),
    ])
    return { petition, signers }
  },
)

const exportList = async (format: 'csv' | 'xlsx'): Promise<void> => {
  actionError.value = ''
  exportResult.value = null
  exportingFormat.value = format
  try {
    exportResult.value = await client.admin.signers.export({
      petitionId,
      format,
    })
  } catch {
    actionError.value =
      'Експорт не створено. Перевірте розширений дозвіл або розмір списку.'
  } finally {
    exportingFormat.value = null
  }
}
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy petition-signers">
    <PetitionsAdminNav :petition-id="petitionId" />
    <header class="dv-page-header"><div class="dv-page-header__text"><p class="dv-page-header__eyebrow">Підтримка петиції № {{ data?.petition.number ?? '—' }}</p><h1 class="dv-page-header__title">Підписанти</h1><span class="dv-page-header__lead">{{ data?.petition.title }}</span></div><div class="dv-page-header__aside"><div><UButton color="neutral" variant="outline" :loading="exportingFormat === 'csv'" :disabled="exportingFormat !== null" @click="exportList('csv')">CSV</UButton><UButton color="neutral" variant="outline" :loading="exportingFormat === 'xlsx'" :disabled="exportingFormat !== null" @click="exportList('xlsx')">XLSX</UButton></div></div></header>
    <UAlert v-if="error || actionError" color="error" title="Дані недоступні" :description="actionError || 'Перевірте дозвіл на перегляд підписантів.'" />
    <section v-if="exportResult" class="petition-signers__export" aria-live="polite"><div><strong>Приватний файл готовий</strong><span>{{ exportResult.rowCount }} {{ ukrainianPlural(exportResult.rowCount, signerForms) }} · посилання діє до {{ formatPetitionDateTime(exportResult.download.expiresAt) }}</span></div><a :href="exportResult.download.url" :download="exportResult.download.filename" target="_blank" rel="noopener noreferrer">Завантажити {{ exportResult.download.filename }}</a></section>
    <UCard><form @submit.prevent="page = 1; refresh()"><UFormField label="Пошук"><UInput v-model="query" type="search" maxlength="200" placeholder="Ім’я, email або телефон" /></UFormField><UButton type="submit" :loading="pending">Знайти</UButton></form></UCard>
    <div v-if="data?.signers.items.length" class="petition-signers__table"><table><thead><tr><th>Підписант</th><th>Контакт</th><th>Підписано</th><th>Згода</th><th>Походження</th></tr></thead><tbody><tr v-for="signer in data.signers.items" :key="`${signer.actor.actorId}:${signer.signedAt}`"><td><b>{{ signer.actor.displayName }}</b><small>{{ signer.actor.actorId }}</small></td><td>{{ signer.actor.email ?? signer.actor.phone ?? '—' }}</td><td>{{ formatPetitionDateTime(signer.signedAt) }}</td><td><code>{{ signer.consentVersion ?? 'імпорт без версії' }}</code></td><td>{{ signer.imported ? 'Імпорт' : 'DOSVIT' }}</td></tr></tbody></table></div>
    <UEmpty v-else-if="!pending && !error" icon="i-lucide-users" title="Підписантів не знайдено" />
    <footer v-if="data && data.signers.total > data.signers.pageSize"><UButton color="neutral" variant="outline" :disabled="page <= 1" @click="page--; refresh()">Назад</UButton><span>Сторінка {{ page }}</span><UButton color="neutral" variant="outline" :disabled="page * data.signers.pageSize >= data.signers.total" @click="page++; refresh()">Далі</UButton></footer>
  </main>
</template>

<style scoped>
.petition-signers > header { display: flex; gap: var(--dv-space-4); align-items: end; justify-content: space-between; }
.petition-signers > header p,.petition-signers > header h1,.petition-signers > header span { margin: 0; }
.petition-signers > header p { color: var(--ui-primary); font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); letter-spacing: var(--dv-tracking-caps); text-transform: uppercase; }
.petition-signers > header h1 { margin: var(--dv-space-1) 0; font-size: var(--dv-title-page); letter-spacing: var(--dv-tracking-tight); }
.petition-signers > header span { color: var(--ui-text-muted); }
.petition-signers > header > div:last-child,.petition-signers form,.petition-signers > footer { display: flex; gap: var(--dv-space-2); align-items: end; }
.petition-signers__export { display: flex; justify-content: space-between; gap: var(--dv-space-4); align-items: center; padding: var(--dv-space-4) var(--dv-space-4); border-left: 5px solid var(--ui-success); background: var(--ui-bg-elevated); }
.petition-signers__export > div { display: grid; gap: var(--dv-space-1); }
.petition-signers__export span { color: var(--ui-text-muted); font-size: var(--dv-text-xs); }
.petition-signers__export a { color: var(--ui-primary); font-weight: var(--dv-weight-bold); }
.petition-signers__table { position: relative; overflow-x: auto; border: var(--dv-border-width) solid var(--ui-border); border-radius: .55rem; }
.petition-signers table { width: 100%; border-collapse: collapse; background: var(--ui-bg); }
.petition-signers th,.petition-signers td { padding: var(--dv-space-3); text-align: left; border-bottom: var(--dv-border-width) solid var(--ui-border); font-size: var(--dv-text-xs); }
.petition-signers th { color: var(--ui-text-muted); background: var(--ui-bg-elevated); font-size: var(--dv-text-2xs); text-transform: uppercase; }
.petition-signers small { display: block; margin-top: var(--dv-space-1); color: var(--ui-text-muted); }
.petition-signers > footer { justify-content: center; }
@media (max-width: 42rem) { .petition-signers > header,.petition-signers__export { align-items: flex-start; flex-direction: column; } }
</style>
