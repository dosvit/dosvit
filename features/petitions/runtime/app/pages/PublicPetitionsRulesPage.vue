<script setup lang="ts">
import { useAsyncData, useHead } from 'nuxt/app'
import { formatPetitionDate } from '../../petitions-view'
import { usePetitionsClient } from '../../use-petitions-client'
import PetitionRichText from '../components/PetitionRichText.vue'
import PetitionsPublicNav from '../components/PetitionsPublicNav.vue'

const client = usePetitionsClient()
const { data, error, pending, refresh } = await useAsyncData(
  'petitions-public-rules',
  () => client.public.rules({}),
)
useHead({ title: 'Правила електронних петицій · DOSVIT' })
</script>

<template>
  <main class="petitions-rules">
    <PetitionsPublicNav />
    <header><p>Умови участі</p><h1>Правила<br />петицій</h1></header>
    <p v-if="pending" aria-live="polite">Завантажуємо правила…</p>
    <section v-else-if="error" role="alert"><h2>Правила не завантажено</h2><button type="button" @click="refresh()">Повторити</button></section>
    <section v-else-if="data"><aside><b>Версія {{ data.version }}</b><span>Чинна від {{ formatPetitionDate(data.effectiveAt) }}</span><NuxtLink class="dv-action" to="/petitions/submit">Створити петицію <Icon name="lucide:arrow-right" aria-hidden="true" /></NuxtLink></aside><PetitionRichText :html="data.contentHtml" /></section>
    <section v-else><h2>Окремі правила не оприлюднено</h2><p>Загальні вимоги відображаються під час створення та підписання петиції.</p></section>
  </main>
</template>

<style scoped>
.petitions-rules { width: min(100% - (2 * var(--dv-gutter)), var(--dv-content-width)); margin: 0 auto; padding: var(--dv-section-gap) 0 6rem; color: var(--dv-text); }
.petitions-rules > header { padding: var(--dv-section-gap) 0 3rem; }
.petitions-rules > header p,.petitions-rules > header h1 { margin: 0; }
.petitions-rules > header p { color: var(--dv-accent); font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); letter-spacing: var(--dv-tracking-caps); text-transform: uppercase; }
.petitions-rules > header h1 { margin-top: var(--dv-space-3); font-size: var(--dv-title-page); letter-spacing: var(--dv-tracking-tight); line-height: var(--dv-leading-tight); }
.petitions-rules > section { display: grid; grid-template-columns: minmax(180px, .4fr) minmax(0, 1.6fr); gap: clamp(2rem, 7vw, 6rem); padding-top: var(--dv-space-8); border-top: var(--dv-border-width) solid var(--dv-border); }
.petitions-rules aside { display: grid; gap: var(--dv-space-2); align-self: start; padding: var(--dv-space-4); background: var(--dv-surface-sunken); border-top: .3rem solid var(--dv-accent); border-radius: var(--dv-radius-md); }
.petitions-rules aside span { color: var(--dv-text-muted); font-size: var(--dv-text-xs); }
.petitions-rules aside a { margin-top: var(--dv-space-3); color: var(--dv-accent); font-weight: var(--dv-weight-bold); }
@media (max-width: 680px) { .petitions-rules > section { grid-template-columns: 1fr; } }

/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
</style>
