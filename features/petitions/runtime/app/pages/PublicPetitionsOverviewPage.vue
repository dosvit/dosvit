<script setup lang="ts">
import { ukrainianPlural } from '@dosvit/localization'
import { useAsyncData, useHead } from 'nuxt/app'
import { usePetitionsClient } from '../../use-petitions-client'
import PetitionCard from '../components/PetitionCard.vue'
import PetitionRichText from '../components/PetitionRichText.vue'
import PetitionsPublicNav from '../components/PetitionsPublicNav.vue'

const client = usePetitionsClient()
const communitySignatureForms = {
  one: 'підпис громади',
  few: 'підписи громади',
  many: 'підписів громади',
} as const
const { data, error, pending, refresh } = await useAsyncData(
  'petitions-public-overview',
  () => client.public.overview({}),
)

useHead({
  title: 'Електронні петиції · DOSVIT',
  meta: [
    {
      name: 'description',
      content: 'Створюйте й підтримуйте електронні петиції до своєї громади.',
    },
  ],
})
</script>

<template>
  <main class="dv-page dv-stack petitions-overview">
    <PetitionsPublicNav />

    <section v-if="error" class="dv-state" role="alert">
      <h1>Петиції тимчасово недоступні</h1>
      <p>Спробуйте оновити сторінку пізніше.</p>
      <button class="dv-btn" type="button" @click="refresh()">Повторити</button>
    </section>
    <p v-else-if="pending && !data" class="dv-state" aria-live="polite">
      Завантажуємо петиції…
    </p>

    <template v-else-if="data">
      <header class="dv-masthead petitions-overview__hero">
        <div class="dv-masthead__copy">
          <p class="dv-masthead__eyebrow">Ініціатива мешканців</p>
          <h1 class="dv-masthead__title">Електронні<br />петиції</h1>
          <span class="dv-masthead__lead">
            Запропонуйте зміну, об’єднайте підтримку громади та отримайте
            офіційну відповідь.
          </span>
          <div>
            <NuxtLink to="/petitions/submit">Створити петицію</NuxtLink>
            <NuxtLink to="/petitions/list">Переглянути всі</NuxtLink>
          </div>
        </div>
        <aside aria-label="Коротка статистика">
          <div><strong>{{ data.statistics.publicPetitions }}</strong><span>оприлюднено</span></div>
          <div><strong>{{ data.statistics.supportedPetitions }}</strong><span>набрали підтримку</span></div>
          <div><strong>{{ data.statistics.answeredPetitions }}</strong><span>отримали відповідь</span></div>
          <div><strong>{{ data.statistics.signatures }}</strong><span>{{ ukrainianPlural(data.statistics.signatures, communitySignatureForms) }}</span></div>
        </aside>
      </header>

      <section class="petitions-overview__steps" aria-labelledby="petition-steps-title">
        <header>
          <p>Як це працює</p>
          <h2 id="petition-steps-title">Від ідеї до відповіді</h2>
        </header>
        <ol>
          <li class="dv-card"><b>01</b><div><strong>Створіть</strong><span>Опишіть проблему та запропонуйте конкретне рішення.</span></div></li>
          <li class="dv-card"><b>02</b><div><strong>Зберіть підписи</strong><span>Після модерації петицію можуть підтримати мешканці.</span></div></li>
          <li class="dv-card"><b>03</b><div><strong>Отримайте відповідь</strong><span>Підтриману ініціативу розгляне відповідальний орган.</span></div></li>
        </ol>
      </section>

      <section class="petitions-overview__recent" aria-labelledby="recent-petitions-title">
        <header>
          <div><p>Останні ініціативи</p><h2 id="recent-petitions-title">Нові петиції</h2></div>
          <NuxtLink to="/petitions/list">
            Усі петиції
            <Icon name="lucide:arrow-right" aria-hidden="true" />
          </NuxtLink>
        </header>
        <div v-if="data.recent.length">
          <PetitionCard v-for="petition in data.recent" :key="petition.id" :petition="petition" />
        </div>
        <p v-else>Оприлюднених петицій поки немає.</p>
      </section>

      <section v-if="data.receptionPoints.length" class="petitions-overview__reception">
        <header><p>Допомога офлайн</p><h2>Пункти прийому</h2></header>
        <ul>
          <li v-for="point in data.receptionPoints" :key="point.id" class="dv-card has-rail">
            <h3>{{ point.name }}</h3>
            <p>{{ point.address.displayLabel }}</p>
            <dl>
              <template v-for="schedule in point.schedules" :key="schedule.id">
                <dt>{{ schedule.displayDays }}</dt><dd>{{ schedule.displayTime }}</dd>
              </template>
            </dl>
            <div>
              <a
                v-for="contact in point.contacts"
                :key="contact.id"
                :href="contact.kind === 'email' ? `mailto:${contact.value}` : `tel:${contact.value}`"
              >{{ contact.value }}</a>
            </div>
          </li>
        </ul>
      </section>

      <section v-if="data.help" class="petitions-overview__help">
        <div><p>Перед поданням</p><h2>Правила участі</h2></div>
        <PetitionRichText :html="data.help.contentHtml" />
        <NuxtLink class="dv-action" to="/petitions/rules">
          Читати повністю
          <Icon name="lucide:arrow-right" aria-hidden="true" />
        </NuxtLink>
      </section>

      <section v-if="data.relatedDocuments.length || data.relatedNews.length" class="petitions-overview__related">
        <header><p>Додатково</p><h2>Матеріали громади</h2></header>
        <div>
          <NuxtLink v-for="document in data.relatedDocuments" :key="document.id" class="dv-card dv-card-link" :to="document.publicPath">
            <small>{{ document.type.title }}</small><b>{{ document.title }}</b>
          </NuxtLink>
          <NuxtLink v-for="article in data.relatedNews" :key="article.id" class="dv-card dv-card-link" :to="`/news/${article.slug}`">
            <small>Новина</small><b>{{ article.title }}</b>
          </NuxtLink>
        </div>
      </section>
    </template>
  </main>
</template>

<style scoped>
.petitions-overview {
  width: min(100% - (2 * var(--dv-gutter)), var(--dv-content-width));
  margin: 0 auto;
  padding: var(--dv-section-gap) 0 6rem;
  color: var(--dv-text);
}


.petitions-overview__hero {
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(280px, 0.65fr);
  gap: clamp(2rem, 7vw, 7rem);
  align-items: end;
  padding: var(--dv-section-gap) 0 var(--dv-section-gap);
}

.petitions-overview__hero p,
.petitions-overview__hero h1,
.petitions-overview__hero span { margin: 0; }
.petitions-overview__hero p,
.petitions-overview section > header p,
.petitions-overview__help > div p {
  color: var(--dv-accent);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}
.petitions-overview__hero h1 {
  margin: var(--dv-space-3) 0 var(--dv-space-5);
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
  line-height: var(--dv-leading-tight);
}
.petitions-overview__hero > div > span {
  display: block;
  max-width: 42rem;
  color: var(--dv-text-muted);
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-normal);
}
.petitions-overview__hero > div > div { display: flex; gap: var(--dv-space-2); margin-top: var(--dv-space-8); }
.petitions-overview__hero > div > div a {
  padding: var(--dv-space-3) var(--dv-space-4);
  color: var(--dv-text-inverse);
  background: var(--dv-accent);
  font-weight: var(--dv-weight-bold);
  text-decoration: none;
}
.petitions-overview__hero > div > div a + a { color: var(--dv-text); background: var(--dv-surface-sunken); }
.petitions-overview__hero aside {
  display: grid;
  grid-template-columns: 1fr 1fr;
  
  
  border-top: 3px solid var(--dv-accent);
}
.petitions-overview__hero aside div { display: grid; padding: var(--dv-space-4); border: var(--dv-border-width) solid var(--dv-text); }
.petitions-overview__hero aside strong { font-size: var(--dv-text-3xl); letter-spacing: var(--dv-tracking-tight); }
.petitions-overview__hero aside span { color: var(--dv-text-muted); font-size: var(--dv-text-2xs); }

.petitions-overview section { }
.petitions-overview section > header h2,
.petitions-overview__help > div h2 { margin: var(--dv-space-1) 0 0; font-size: var(--dv-title-page); letter-spacing: var(--dv-tracking-tight); }
.petitions-overview section > header p,
.petitions-overview section > header h2,
.petitions-overview__help > div p,
.petitions-overview__help > div h2 { margin-block-start: 0; }

.petitions-overview__steps ol {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr));
  gap: var(--dv-space-4);
  margin: var(--dv-space-8) 0 0;
  padding: 0;
  list-style: none;
}
.petitions-overview__steps li { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: var(--dv-space-4); padding: var(--dv-space-6); }
.petitions-overview__steps li > b { color: var(--dv-accent); font-size: 2rem; }
.petitions-overview__steps li div { display: grid; gap: var(--dv-space-2); }
.petitions-overview__steps li span { color: var(--dv-text-muted); font-size: var(--dv-text-xs); line-height: var(--dv-leading-normal); }

.petitions-overview__recent > header { display: flex; align-items: end; justify-content: space-between; }
.petitions-overview__recent > header a { color: var(--dv-accent); font-weight: var(--dv-weight-bold); }
.petitions-overview__recent > div { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--dv-space-3); margin-top: var(--dv-space-8); }

.petitions-overview__reception ul { display: grid; grid-template-columns: repeat(2, 1fr); gap: var(--dv-space-4); margin: var(--dv-space-8) 0 0; padding: 0; list-style: none; }
.petitions-overview__reception li { padding: var(--dv-space-5); }
.petitions-overview__reception h3 { margin-top: 0; }
.petitions-overview__reception dl { display: grid; grid-template-columns: 1fr 1fr; font-size: var(--dv-text-xs); }
.petitions-overview__reception dd { text-align: right; }
.petitions-overview__reception li > div { display: flex; flex-wrap: wrap; gap: var(--dv-space-2); }
.petitions-overview__reception a { color: var(--dv-accent); font-weight: var(--dv-weight-bold); }

.petitions-overview__help { display: grid; grid-template-columns: 0.65fr 1.15fr auto; gap: var(--dv-space-8); align-items: start; padding: var(--dv-space-8); background: var(--dv-surface-sunken);
  border-radius: var(--dv-radius-md);
}
.petitions-overview__help > a { color: var(--dv-accent); font-weight: var(--dv-weight-bold); }
.petitions-overview__reception a,
.petitions-overview__help > div p,
.petitions-overview__help > a { color: var(--dv-accent); }
.petitions-overview__related > div { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr)); gap: var(--dv-space-4); margin-top: var(--dv-space-8); }
.petitions-overview__related a { display: grid; gap: var(--dv-space-2); min-height: 7rem; padding: var(--dv-space-4); }
.petitions-overview__related small { color: var(--dv-accent); font-weight: var(--dv-weight-bold); text-transform: uppercase; }

@media (max-width: 820px) {
  .petitions-overview__hero,
  .petitions-overview__help { grid-template-columns: 1fr; }
  .petitions-overview__steps ol,
  .petitions-overview__recent > div,
  .petitions-overview__related > div { grid-template-columns: 1fr; }
}
@media (max-width: 600px) {
  .petitions-overview__reception ul { grid-template-columns: 1fr; }
}

/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
</style>
