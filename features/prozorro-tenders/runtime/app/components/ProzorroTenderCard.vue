<script setup lang="ts">
import type { ProzorroTenderPublic } from '@dosvit/contracts/prozorro-tenders'

import {
  formatProzorroDateTime,
  formatProzorroMoney,
  prozorroProcurementTypeLabel,
  prozorroStatusLabel,
} from '../../prozorro-tenders-view'

defineProps<{ readonly tender: ProzorroTenderPublic }>()
</script>

<template>
  <article class="dv-card tender-card">
    <header>
      <a :href="tender.externalUrl" target="_blank" rel="noopener noreferrer">
        {{ tender.tenderId }}
        <span aria-hidden="true"><Icon name="lucide:external-link" /></span>
      </a>
      <span :data-group="tender.statusGroup">{{ prozorroStatusLabel(tender.status) }}</span>
    </header>
    <h2>{{ tender.title }}</h2>
    <p v-if="tender.description">{{ tender.description }}</p>
    <NuxtLink
      v-if="tender.owners[0]?.publicPath"
      class="tender-card__owner"
      :to="tender.owners[0].publicPath"
    >
      {{ tender.owners[0].title }}
    </NuxtLink>
    <dl>
      <div><dt>ЄДРПОУ</dt><dd>{{ tender.procuringEntityEdrpou }}</dd></div>
      <div><dt>Тип</dt><dd>{{ prozorroProcurementTypeLabel(tender.procurementMethodType) }}</dd></div>
      <div><dt>Початок прийому</dt><dd>{{ formatProzorroDateTime(tender.tenderPeriod.startAt) }}</dd></div>
      <div><dt>Завершення прийому</dt><dd>{{ formatProzorroDateTime(tender.tenderPeriod.endAt) }}</dd></div>
      <div v-if="tender.value"><dt>Очікувана вартість</dt><dd>{{ formatProzorroMoney(tender.value.amount, tender.value.currency) }}</dd></div>
    </dl>
  </article>
</template>

<style scoped>
.tender-card {
  display: grid;
  gap: var(--dv-space-4);
  padding: var(--dv-space-5);
}

.tender-card header {
  display: flex;
  align-items: start;
  justify-content: space-between;
  gap: var(--dv-space-3);
}

.tender-card header a {
  color: var(--dv-text);
  font-size: var(--dv-text-lg);
  font-weight: var(--dv-weight-bold);
  text-decoration: none;
}

.tender-card header > span {
  padding: var(--dv-space-1) var(--dv-space-2);
  color: var(--dv-text-inverse);
  background: var(--dv-text-muted);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
}

.tender-card header > span[data-group='active'] { background: var(--dv-surface-inverse); }
.tender-card header > span[data-group='completed'] { background: var(--dv-info); }
.tender-card header > span[data-group='cancelled'] { background: var(--dv-accent); }

.tender-card h2 {
  margin: 0;
  font-size: var(--dv-text-xl);
  line-height: var(--dv-leading-tight);
}

.tender-card > p {
  display: -webkit-box;
  overflow: hidden;
  margin: 0;
  color: var(--dv-text-muted);
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
}

.tender-card__owner {
  color: var(--dv-text);
  font-weight: var(--dv-weight-bold);
}

.tender-card dl {
  display: grid;
  gap: var(--dv-space-2);
  margin: 0;
  padding-top: var(--dv-space-3);
  border-top: var(--dv-border-width) solid var(--dv-border);
}

.tender-card dl div {
  display: flex;
  justify-content: space-between;
  gap: var(--dv-space-4);
}

.tender-card dt { color: var(--dv-text-muted); }
.tender-card dd { margin: 0; font-weight: var(--dv-weight-bold); text-align: right; }

/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
</style>
