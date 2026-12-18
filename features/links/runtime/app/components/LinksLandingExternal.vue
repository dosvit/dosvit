<script setup lang="ts">
import { useAsyncData } from 'nuxt/app'

import { useLinksClient } from '../../use-links-client'
import LinksExternalLinks from './LinksExternalLinks.vue'

defineProps<{ sectionKey?: string }>()

const client = useLinksClient()
const { data, error, pending } = await useAsyncData(
  'landing-links-external',
  () => client.list({}),
)
</script>

<template>
  <div class="dv-section">
    <header class="dv-section-header">
      <div>
        <p class="dv-eyebrow">Корисні переходи</p>
        <h2 class="dv-section-header__title">Сторонні сервіси</h2>
      </div>
      <NuxtLink class="dv-section-header__action" to="/links">
        Усі посилання
        <Icon name="lucide:arrow-right" aria-hidden="true" />
      </NuxtLink>
    </header>
    <p v-if="pending" class="dv-state">
      Завантажуємо посилання…
    </p>
    <p v-else-if="error" class="dv-state is-error" role="alert">
      Посилання тимчасово недоступні.
    </p>
    <p v-else-if="data?.length === 0" class="dv-state">
      Корисних посилань поки немає.
    </p>
    <LinksExternalLinks v-else :links="data ?? []" />
  </div>
</template>

