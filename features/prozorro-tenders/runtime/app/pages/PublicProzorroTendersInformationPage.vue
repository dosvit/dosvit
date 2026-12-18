<script setup lang="ts">
import { useHead } from 'nuxt/app'

import ProzorroPublicNav from '../components/ProzorroPublicNav.vue'

useHead({ title: 'Довідка про Prozorro · DOSVIT' })
</script>

<template>
  <main class="prozorro-info">
    <ProzorroPublicNav />
    <article>
      <p class="eyebrow">Як користуватися</p>
      <h1>Довідка про закупівлі</h1>
      <p class="lead">Перевіряйте закупівлі установ громади й аналізуйте використання публічних коштів.</p>
      <h2>Що показує розділ</h2>
      <p>Дані надходять із системи <a href="https://prozorro.gov.ua/" target="_blank" rel="noopener noreferrer">Prozorro</a>. Для кожної закупівлі показано замовника, стан, тип процедури, строки та очікувану вартість, якщо ці поля є у джерелі.</p>
      <h2>Як шукати</h2>
      <p>Введіть частину назви, номер закупівлі або код ЄДРПОУ. Додатково звузьте перелік за замовником, станом чи типом процедури. Якщо назва товару могла бути сформульована інакше, спробуйте кілька синонімів.</p>
      <h2>Деталі та документи</h2>
      <p>Номер закупівлі відкриває сторінку джерела в новій вкладці. Саме там доступні повний перебіг процедури, первинні документи й актуальні уточнення.</p>
      <aside>Час останнього успішного імпорту завжди показано поруч із переліком і статистикою. Невдалий або неповний запуск не видаляє попередні дані.</aside>
    </article>
  </main>
</template>

<style scoped>
.prozorro-info { display: grid; gap: var(--dv-space-8); width: min(100% - (2 * var(--dv-gutter)), var(--dv-content-narrow)); margin: 0 auto; padding: var(--dv-space-5) 0 var(--dv-space-20); color: var(--dv-text); }
.prozorro-info article { padding: var(--dv-section-gap); background: var(--dv-surface-sunken); border-radius: var(--dv-radius-md); }
.eyebrow { margin: 0; color: var(--dv-accent); font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); letter-spacing: var(--dv-tracking-caps); text-transform: uppercase; }
.prozorro-info h1 { max-width: 50rem; margin: var(--dv-space-3) 0 var(--dv-space-6); font-size: var(--dv-title-page); letter-spacing: var(--dv-tracking-tight); line-height: var(--dv-leading-tight); }
.prozorro-info h2 { margin-top: var(--dv-space-10); font-size: 1.4rem; }
.prozorro-info p { max-width: 52rem; line-height: var(--dv-leading-relaxed); }
.prozorro-info .lead { color: var(--dv-text-subtle); font-size: var(--dv-text-xl); }
.prozorro-info a { color: var(--dv-text); font-weight: var(--dv-weight-bold); }
.prozorro-info aside { margin-top: var(--dv-space-10); padding: var(--dv-space-5); border-left: 5px solid var(--dv-accent); background: var(--dv-surface); line-height: var(--dv-leading-normal); border-radius: var(--dv-radius-md); }

/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
</style>
