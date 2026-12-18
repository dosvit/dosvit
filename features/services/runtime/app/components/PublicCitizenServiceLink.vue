<script setup lang="ts">
import type { PublicCitizenServiceSummary } from '@dosvit/contracts/services'
import { computed } from 'vue'

import { citizenServiceLink } from '../../services-view'

const props = defineProps<{
  item: PublicCitizenServiceSummary
}>()

const link = computed(() => citizenServiceLink(props.item))
</script>

<template>
  <a
    v-if="link.external"
    class="dv-list__row citizen-service-link"
    :href="link.href"
    target="_blank"
    rel="external noopener noreferrer"
  >
    <span class="citizen-service-link__text">
      <strong>{{ item.title }}</strong>
      <small class="dv-card__meta">Зовнішній сервіс</small>
    </span>
    <Icon name="lucide:external-link" aria-hidden="true" />
    <span class="dv-visually-hidden"> (відкриється в новій вкладці)</span>
  </a>
  <NuxtLink v-else class="dv-list__row citizen-service-link" :to="link.href">
    <span class="citizen-service-link__text">
      <strong>{{ item.title }}</strong>
      <small class="dv-card__meta">Деталі послуги</small>
    </span>
    <Icon name="lucide:arrow-right" aria-hidden="true" />
  </NuxtLink>
</template>

<style scoped>
.citizen-service-link {
  color: var(--dv-text);
}

.citizen-service-link:hover strong {
  color: var(--dv-accent);
}

.citizen-service-link__text {
  display: grid;
  gap: var(--dv-space-1);
  min-width: 0;
}

.citizen-service-link svg {
  flex: 0 0 auto;
  color: var(--dv-accent);
}
</style>
