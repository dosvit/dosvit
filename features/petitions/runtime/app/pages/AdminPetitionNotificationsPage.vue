<script setup lang="ts">
import { useAsyncData } from 'nuxt/app'
import { ref } from 'vue'
import {
  formatPetitionDateTime,
  petitionNotificationStateLabels,
} from '../../petitions-view'
import { usePetitionsClient } from '../../use-petitions-client'
import PetitionsAdminNav from '../components/PetitionsAdminNav.vue'

const client = usePetitionsClient()
const states = ref<Array<'pending' | 'delivered' | 'failed' | 'cancelled'>>([])
const actionError = ref('')
const actionMessage = ref('')
const { data, error, pending, refresh } = await useAsyncData(
  'petitions-admin-notifications',
  () =>
    client.admin.notifications.list({
      petitionId: null,
      states: states.value,
      page: 1,
      pageSize: 50,
    }),
)

const retry = async (deliveryId: string): Promise<void> => {
  actionError.value = ''
  actionMessage.value = ''
  try {
    await client.admin.notifications.retry({ deliveryId })
    actionMessage.value = 'Повторну доставку поставлено в чергу.'
    await refresh()
  } catch {
    actionError.value = 'Повтор не заплановано. Перевірте стан доставки.'
  }
}
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy petition-notifications">
    <PetitionsAdminNav />
    <header class="dv-page-header"><div class="dv-page-header__text"><p class="dv-page-header__eyebrow">Доставка повідомлень</p><h1 class="dv-page-header__title">Сповіщення</h1><span class="dv-page-header__lead">Стан шаблонних повідомлень за подіями петицій.</span></div></header>
    <UAlert v-if="error || actionError" color="error" title="Дію не виконано" :description="actionError || 'Список не завантажено.'" />
    <UAlert v-if="actionMessage" color="success" title="Готово" :description="actionMessage" />
    <UCard><form @submit.prevent="refresh()"><UFormField label="Стан" class="petition-notifications__state"><USelect v-model="states" multiple value-key="value" placeholder="Усі стани" class="w-full" :items="Object.entries(petitionNotificationStateLabels).map(([value, label]) => ({ value, label }))" /></UFormField><UButton type="submit" :loading="pending">Застосувати</UButton></form></UCard>
    <div v-if="data?.items.length" class="petition-notifications__table"><table><thead><tr><th>Шаблон</th><th>Петиція</th><th>Стан</th><th>Спроби</th><th>Час</th><th>Помилка</th><th></th></tr></thead><tbody><tr v-for="delivery in data.items" :key="delivery.id"><td><code>{{ delivery.templateKey }}</code></td><td><NuxtLink :to="`/petitions/${delivery.petitionId}`">{{ delivery.petitionId.slice(0, 8) }}…</NuxtLink></td><td><b :data-state="delivery.state">{{ petitionNotificationStateLabels[delivery.state] }}</b></td><td>{{ delivery.attemptCount }}</td><td><small>створено {{ formatPetitionDateTime(delivery.createdAt) }}<br />наступна {{ formatPetitionDateTime(delivery.nextAttemptAt) }}</small></td><td><code>{{ delivery.lastErrorCode ?? '—' }}</code></td><td><UButton v-if="delivery.state === 'failed'" size="sm" color="neutral" variant="soft" @click="retry(delivery.id)">Повторити</UButton></td></tr></tbody></table></div>
    <UEmpty v-else-if="!pending && !error" icon="i-lucide-bell" title="Доставок за цими умовами немає" />
  </main>
</template>

<style scoped>
.petition-notifications > header p,.petition-notifications > header h1,.petition-notifications > header span { margin: 0; }
.petition-notifications > header p { color: var(--ui-primary); font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); letter-spacing: var(--dv-tracking-caps); text-transform: uppercase; }
.petition-notifications > header h1 { margin: var(--dv-space-1) 0; font-size: var(--dv-title-page); letter-spacing: var(--dv-tracking-tight); }
.petition-notifications > header span { color: var(--ui-text-muted); }
.petition-notifications form { display: flex; flex-wrap: wrap; gap: var(--dv-space-3); align-items: end; }
.petition-notifications__state { flex: 0 1 16rem; min-width: 0; }
.petition-notifications__table { position: relative; overflow-x: auto; border: var(--dv-border-width) solid var(--ui-border); border-radius: .55rem; }
.petition-notifications table { width: 100%; min-width: 900px; border-collapse: collapse; background: var(--ui-bg); }
.petition-notifications th,.petition-notifications td { padding: var(--dv-space-3); text-align: left; border-bottom: var(--dv-border-width) solid var(--ui-border); font-size: var(--dv-text-xs); }
.petition-notifications th { color: var(--ui-text-muted); background: var(--ui-bg-elevated); font-size: var(--dv-text-2xs); text-transform: uppercase; }
.petition-notifications td > b { display: inline-flex; padding: var(--dv-space-1) var(--dv-space-2); border-radius: 999px; background: var(--ui-bg-elevated); }
.petition-notifications td > b[data-state='failed'] { color: var(--dv-text); background: var(--dv-accent-soft); }
.petition-notifications td > b[data-state='delivered'] { color: var(--dv-text); background: var(--dv-success-soft); }
</style>
