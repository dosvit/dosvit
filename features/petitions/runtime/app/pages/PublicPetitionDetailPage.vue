<script setup lang="ts">
import type { PetitionPublicDetail } from '@dosvit/contracts/petitions'
import { ukrainianPlural } from '@dosvit/localization'
import { useAsyncData, useHead, useRoute } from 'nuxt/app'
import { computed, ref } from 'vue'
import {
  formatPetitionDate,
  petitionFileSize,
  petitionLifecycleLabels,
  petitionRemainingDays,
  petitionResponsibleLabel,
} from '../../petitions-view'
import { usePetitionsClient } from '../../use-petitions-client'
import PetitionCard from '../components/PetitionCard.vue'
import PetitionProgress from '../components/PetitionProgress.vue'
import PetitionRichText from '../components/PetitionRichText.vue'
import PetitionSigningPanel from '../components/PetitionSigningPanel.vue'
import PetitionsPublicNav from '../components/PetitionsPublicNav.vue'

const client = usePetitionsClient()
const dayForms = {
  one: 'день',
  few: 'дні',
  many: 'днів',
} as const
const route = useRoute()
const id = typeof route.params.id === 'string' ? route.params.id : ''
const { data, error, pending, refresh } = await useAsyncData(
  `petitions-public-detail:${id}`,
  async () => {
    const [petition, overview] = await Promise.all([
      client.public.get({ id }),
      client.public.overview({}),
    ])
    return { petition, consent: overview.consent }
  },
)
const downloadError = ref('')

type PetitionStoredFile = PetitionPublicDetail['media']['gallery'][number]

const download = async (file: PetitionStoredFile): Promise<void> => {
  downloadError.value = ''
  try {
    const result = await client.public.download({ relationId: file.relationId })
    globalThis.open?.(result.url, '_blank', 'noopener,noreferrer')
  } catch {
    downloadError.value = 'Файл тимчасово недоступний. Спробуйте пізніше.'
  }
}

useHead({
  title: computed(() =>
    data.value
      ? `Петиція № ${data.value.petition.number} · DOSVIT`
      : 'Електронна петиція · DOSVIT',
  ),
})
</script>

<template>
  <main class="dv-page dv-stack petition-detail">
    <PetitionsPublicNav />
    <p v-if="pending && !data" class="dv-state" aria-live="polite">Завантажуємо петицію…</p>
    <section v-else-if="error || !data" class="dv-state" role="alert">
      <b aria-hidden="true"><Icon name="lucide:triangle-alert" /></b><div><h1>Петицію не знайдено</h1><p>Вона могла бути на модерації, відхилена або розділ вимкнено.</p><button class="dv-btn" type="button" @click="refresh()">Повторити</button><NuxtLink to="/petitions/list">До каталогу</NuxtLink></div>
    </section>

    <template v-else>
      <header class="dv-masthead petition-detail__hero">
        <div class="dv-masthead__copy petition-detail__kicker"><span :style="{ background: data.petition.category.color }" />{{ data.petition.category.label }} · № {{ data.petition.number }}</div>
        <h1 class="dv-masthead__title">{{ data.petition.title }}</h1>
        <div class="dv-meta petition-detail__meta"><b>{{ petitionLifecycleLabels[data.petition.lifecycle] }}</b><span class="dv-masthead__lead">Оприлюднено {{ formatPetitionDate(data.petition.publishedAt) }}</span><span>Відповідальний: {{ petitionResponsibleLabel(data.petition.responsible) }}</span></div>
      </header>

      <div class="dv-layout petition-detail__layout">
        <aside>
          <PetitionSigningPanel
            v-if="data.petition.lifecycle === 'collecting'"
            :petition-id="data.petition.id"
            :signature-count="data.petition.signatureCount"
            :required-signature-count="data.petition.requiredSignatureCount"
            :consent-version="data.consent.version"
            :consent-html="data.consent.contentHtml"
          />
          <section v-else class="dv-inverse petition-detail__result">
            <p>Підтримка</p><h2>{{ petitionLifecycleLabels[data.petition.lifecycle] }}</h2>
            <PetitionProgress :signed="data.petition.signatureCount" :required="data.petition.requiredSignatureCount" />
          </section>
          <dl>
            <div><dt>Підписів</dt><dd>{{ data.petition.signatureCount }}</dd></div>
            <div><dt>Потрібно</dt><dd>{{ data.petition.requiredSignatureCount }}</dd></div>
            <div v-if="data.petition.lifecycle === 'collecting'"><dt>Залишилось</dt><dd>{{ petitionRemainingDays(data.petition.signatureDeadlineAt) }} {{ ukrainianPlural(petitionRemainingDays(data.petition.signatureDeadlineAt), dayForms) }}</dd></div>
            <div><dt>Дедлайн</dt><dd>{{ formatPetitionDate(data.petition.signatureDeadlineAt) }}</dd></div>
          </dl>
        </aside>

        <div class="petition-detail__main">
          <section><p>Текст звернення</p><h2>Суть петиції</h2><PetitionRichText :html="data.petition.bodyHtml" /></section>

          <section v-if="data.petition.media.cover || data.petition.media.gallery.length" class="dv-gallery petition-detail__gallery">
            <p>Візуальні матеріали</p><h2>Фото</h2>
            <div><button v-if="data.petition.media.cover" type="button" @click="download(data.petition.media.cover)"><span>Обкладинка</span><b>{{ data.petition.media.cover.title ?? data.petition.media.cover.originalName }}</b><small>{{ petitionFileSize(data.petition.media.cover.byteSize) }}</small></button><button v-for="file in data.petition.media.gallery" :key="file.relationId" type="button" @click="download(file)"><span>Зображення</span><b>{{ file.title ?? file.originalName }}</b><small>{{ petitionFileSize(file.byteSize) }}</small></button></div>
          </section>

          <section v-if="data.petition.media.documents.length" class="dv-file-list petition-detail__files">
            <p>Додатки</p><h2>Документи</h2><ul><li v-for="file in data.petition.media.documents" :key="file.relationId"><button type="button" @click="download(file)"><span aria-hidden="true"><Icon name="lucide:download" /></span><div><b>{{ file.title ?? file.originalName }}</b><small>{{ file.mediaType }} · {{ petitionFileSize(file.byteSize) }}</small></div></button></li></ul>
          </section>
          <p v-if="downloadError" role="alert">{{ downloadError }}</p>

          <section v-if="data.petition.responseHtml" class="petition-detail__response">
            <p>Офіційна позиція</p><h2>Відповідь на петицію</h2><PetitionRichText :html="data.petition.responseHtml" />
            <ul v-if="data.petition.media.response.length"><li v-for="file in data.petition.media.response" :key="file.relationId"><button type="button" @click="download(file)"><Icon name="lucide:download" aria-hidden="true" /> {{ file.title ?? file.originalName }}</button></li></ul>
          </section>

          <section class="petition-detail__history"><p>Хід розгляду</p><h2>Історія</h2><ol><li v-for="event in data.petition.history" :key="event.id"><time :datetime="event.createdAt">{{ formatPetitionDate(event.createdAt) }}</time><b>{{ petitionLifecycleLabels[event.to] }}</b></li></ol></section>
        </div>
      </div>

      <section v-if="data.petition.similar.length" class="petition-detail__similar"><header><p>Схожа тема</p><h2>Інші петиції</h2></header><div><PetitionCard v-for="petition in data.petition.similar" :key="petition.id" :petition="petition" /></div></section>
    </template>
  </main>
</template>

<style scoped>
.petition-detail { width: min(100% - (2 * var(--dv-gutter)), var(--dv-content-width)); margin: 0 auto; padding: var(--dv-section-gap) 0 6rem; color: var(--dv-text); }

.petition-detail__hero { padding: var(--dv-section-gap) 0 var(--dv-section-gap); border-bottom: var(--dv-border-width) solid var(--dv-border); }
.petition-detail__kicker { display: flex; gap: var(--dv-space-2); align-items: center; color: var(--dv-accent); font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); letter-spacing: var(--dv-tracking-caps); text-transform: uppercase; }
.petition-detail__kicker span { width: .75rem; height: .75rem; border-radius: 50%; }
.petition-detail__hero h1 { max-width: 1000px; margin: var(--dv-space-4) 0 var(--dv-space-8); font-size: var(--dv-title-page); letter-spacing: var(--dv-tracking-tight); line-height: var(--dv-leading-tight); }
.petition-detail__meta { display: flex; flex-wrap: wrap; gap: var(--dv-space-2); }
.petition-detail__meta > * { padding: var(--dv-space-2) var(--dv-space-3); color: var(--dv-text-muted); background: var(--dv-surface-sunken); font-size: var(--dv-text-xs); border-radius: var(--dv-radius-sm); }
.petition-detail__meta b { color: var(--dv-text-inverse); background: var(--dv-accent); }
.petition-detail__layout {
  padding-top: var(--dv-section-gap);
}
.petition-detail__layout > aside { position: sticky; top: 1rem; display: grid; gap: var(--dv-space-4); align-self: start; }
.petition-detail__layout > aside > dl { margin: 0; padding: var(--dv-space-4); background: var(--dv-surface-sunken); border-radius: var(--dv-radius-md); }
.petition-detail__layout > aside > dl div { display: flex; justify-content: space-between; padding: var(--dv-space-2) 0; border-bottom: var(--dv-border-width) solid var(--dv-border); }
.petition-detail__layout dt,.petition-detail__layout dd { margin: 0; font-size: var(--dv-text-xs); }
.petition-detail__layout dd { font-weight: var(--dv-weight-bold); }
.petition-detail__result { display: grid; gap: var(--dv-space-4); padding: var(--dv-space-6); background: var(--dv-surface-inverse); border-bottom: .4rem solid var(--dv-accent); }
.petition-detail__result p,.petition-detail__result h2 { margin: 0; }
.petition-detail__main { display: grid; gap: clamp(3rem, 8vw, 6rem); }
.petition-detail__main section > p,.petition-detail__similar header p { margin: 0; color: var(--dv-accent); font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); letter-spacing: var(--dv-tracking-caps); text-transform: uppercase; }
.petition-detail__main section > h2,.petition-detail__similar header h2 { margin: var(--dv-space-2) 0 var(--dv-space-6); font-size: var(--dv-title-page); letter-spacing: var(--dv-tracking-tight); line-height: var(--dv-leading-tight); }
.petition-detail__gallery > div { display: grid; grid-template-columns: repeat(2, 1fr); gap: var(--dv-space-3); }
.petition-detail__gallery button { display: grid; gap: var(--dv-space-1); min-height: 9rem; padding: var(--dv-space-4); text-align: left; background: var(--dv-surface-sunken); border: 0; border-top: .3rem solid var(--dv-accent); cursor: pointer; border-radius: var(--dv-radius-md); }
.petition-detail__gallery button span { color: var(--dv-accent); font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); text-transform: uppercase; }
.petition-detail__gallery button small { align-self: end; color: var(--dv-text-muted); }
.petition-detail__files ul,.petition-detail__response ul { display: grid; gap: var(--dv-space-2); margin: 0; padding: 0; list-style: none; }
.petition-detail__files button { display: grid; grid-template-columns: auto 1fr; gap: var(--dv-space-3); width: 100%; padding: var(--dv-space-4); text-align: left; background: var(--dv-surface-sunken); border: 0; border-radius: var(--dv-radius-md); }
.petition-detail__files button > span { display: grid; place-items: center; width: 2.5rem; height: 2.5rem; color: var(--dv-text-inverse); background: var(--dv-text); }
.petition-detail__files button div { display: grid; gap: var(--dv-space-1); }
.petition-detail__files small { color: var(--dv-text-muted); }
.petition-detail__response { padding: clamp(1.4rem, 4vw, 2.3rem); background: var(--dv-surface-sunken); border-left: .4rem solid var(--dv-accent);
  border-radius: var(--dv-radius-md);
}
.petition-detail__response button { padding: var(--dv-space-2); color: var(--dv-accent); background: transparent; border: var(--dv-border-width) solid var(--dv-border); }
.petition-detail__result :deep(.dv-progress__label) { color: var(--dv-text-inverse); }
.petition-detail__result :deep(.dv-progress__percent) { color: var(--dv-link); }
.petition-detail__history ol { margin: 0; padding: 0; border-left: var(--dv-border-width) solid var(--dv-border); list-style: none; }
.petition-detail__history li { display: grid; grid-template-columns: 10rem 1fr; gap: var(--dv-space-4); padding: .7rem var(--dv-space-4); border-bottom: var(--dv-border-width) solid var(--dv-border); }
.petition-detail__history time { color: var(--dv-text-muted); font-size: var(--dv-text-xs); }
.petition-detail__similar { }
.petition-detail__similar > div { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--dv-space-3); margin-top: var(--dv-space-8); }
@media (max-width: 800px) { .petition-detail__layout { grid-template-columns: 1fr; } .petition-detail__layout > aside { position: static; } .petition-detail__similar > div { grid-template-columns: 1fr; } }
@media (max-width: 560px) { .petition-detail__gallery > div { grid-template-columns: 1fr; } .petition-detail__history li { grid-template-columns: 1fr; gap: var(--dv-space-1); } }

/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
</style>
