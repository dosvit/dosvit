<script setup lang="ts">
import { useAsyncData, useHead } from 'nuxt/app'
import { useLinksClient } from '../../use-links-client'
import LinksExternalLinks from '../components/LinksExternalLinks.vue'

const client = useLinksClient()
const {
  data: links,
  error,
  pending,
} = await useAsyncData('links-public-list', () => client.list({}))

useHead({
  title: 'Сторонні сервіси · DOSVIT',
  meta: [
    {
      name: 'description',
      content: 'Перевірені зовнішні сервіси та корисні ресурси громади.',
    },
  ],
})
</script>

<template>
  <main class="dv-page">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">Добірка громади</p>
        <h1 class="dv-page-header__title">Сторонні сервіси</h1>
        <p class="dv-page-header__lead">
          Посилання ведуть на зовнішні сайти та відкриваються в новій вкладці.
        </p>
      </div>
    </header>

    <p v-if="pending" class="dv-state" aria-live="polite">
      Завантажуємо сервіси…
    </p>
    <section v-else-if="error" class="dv-empty">
      <span class="dv-empty__icon" aria-hidden="true">
        <Icon name="lucide:circle-alert" />
      </span>
      <h2 class="dv-empty__title">Сервіси тимчасово недоступні</h2>
      <p class="dv-empty__text">Спробуйте оновити сторінку трохи пізніше.</p>
    </section>
    <LinksExternalLinks v-else-if="links?.length" :links="links" />
    <section v-else class="dv-empty">
      <span class="dv-empty__icon" aria-hidden="true">
        <Icon name="lucide:arrow-up-right" />
      </span>
      <h2 class="dv-empty__title">Поки що немає активних сервісів</h2>
      <p class="dv-empty__text">
        Добірка з’явиться тут після її оновлення громадою.
      </p>
    </section>
  </main>
</template>
