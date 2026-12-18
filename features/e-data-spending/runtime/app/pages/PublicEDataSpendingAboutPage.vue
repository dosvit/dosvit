<script setup lang="ts">
import { useAsyncData, useHead } from 'nuxt/app'

import { useEDataSpendingClient } from '../../use-e-data-spending-client'
import EDataSpendingPublicNav from '../components/EDataSpendingPublicNav.vue'

const client = useEDataSpendingClient()
const { data, error, pending, refresh } = await useAsyncData(
  'e-data-spending-about',
  () => client.public.about({}),
)
useHead({ title: 'Про використання публічних коштів · DOSVIT' })
</script>

<template>
  <main class="about-page"><EDataSpendingPublicNav /><header class="dv-page-header"><div class="dv-page-header__text"><p class="dv-page-header__eyebrow">Прозорі фінанси</p><h1 class="dv-page-header__title">Про розділ</h1><p class="dv-page-header__lead">Як читати відомості про транзакції та договори громади.</p></div></header><p v-if="pending" class="state">Завантажуємо текст…</p><section v-else-if="error" class="state" role="alert"><h2>Текст не завантажено</h2><button type="button" @click="refresh()">Повторити</button></section><article v-else-if="data" class="dv-card prose" v-html="data.html" /></main>
</template>

<style scoped>
.about-page { display: grid; gap: var(--dv-space-6); width: min(100% - (2 * var(--dv-gutter)), var(--dv-content-narrow)); margin: 0 auto; padding: var(--dv-space-5) 0 var(--dv-space-20); color: var(--dv-text); }.prose { padding: var(--dv-section-gap); font-size: var(--dv-text-md); line-height: var(--dv-leading-relaxed); }.prose :deep(a) { color: var(--dv-text); }.state { padding: var(--dv-space-16) var(--dv-space-8); border: 1px dashed var(--dv-border-strong); text-align: center; }.state button { padding: var(--dv-space-3) var(--dv-space-3); border: 0; color: var(--dv-text-inverse); background: var(--dv-surface-inverse); font: inherit; font-weight: var(--dv-weight-bold); }

/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
</style>
