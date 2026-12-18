<script setup lang="ts">
import { useUnsavedChanges } from '@dosvit/admin-forms/unsaved-changes'
import type { MunicipalityFeedbackStatus } from '@dosvit/contracts/municipality-profile'
import type { TiptapDocument } from '@dosvit/contracts/rich-text'
import RichTextEditor from '@dosvit/rich-text/vue'
import { createError, useAsyncData, useHead, useRoute } from 'nuxt/app'
import { reactive, ref } from 'vue'

import { useMunicipalityProfileClient } from '../../use-municipality-profile-client'
import MunicipalityProfileAdminNav from '../components/MunicipalityProfileAdminNav.vue'

const route = useRoute()
const feedbackId = String(route.params.feedbackId ?? '')
const client = useMunicipalityProfileClient()
const { data: remoteFeedback, error } = await useAsyncData(
  `municipality-feedback-${feedbackId}`,
  () => client.feedback.admin.get({ id: feedbackId }),
)
const initialFeedback = remoteFeedback.value
if (!initialFeedback) {
  throw createError({
    statusCode: 404,
    message: 'Звернення не знайдено',
    cause: error.value,
  })
}
const feedback = ref(initialFeedback)
const draft = reactive<{
  status: MunicipalityFeedbackStatus
  staffComment: TiptapDocument
}>({
  status: initialFeedback.status,
  staffComment: structuredClone(initialFeedback.staffComment),
})
const saving = ref(false)
const notice = ref('')
const downloadingId = ref<string | null>(null)
const { markSaved } = useUnsavedChanges(draft)
markSaved()
const formatDate = (value: string): string =>
  new Intl.DateTimeFormat('uk-UA', {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone: 'Europe/Kyiv',
  }).format(new Date(value))

const save = async (): Promise<void> => {
  saving.value = true
  notice.value = ''
  try {
    const updated = await client.feedback.admin.update({
      id: feedbackId,
      ...draft,
    })
    feedback.value = updated
    Object.assign(draft, {
      status: updated.status,
      staffComment: structuredClone(updated.staffComment),
    })
    markSaved()
    notice.value = 'Звернення оновлено.'
  } catch {
    notice.value = 'Не вдалося оновити звернення. Перевірте доступ і повторіть.'
  } finally {
    saving.value = false
  }
}
const download = async (attachmentId: string): Promise<void> => {
  downloadingId.value = attachmentId
  notice.value = ''
  try {
    const result = await client.feedback.admin.download({ id: attachmentId })
    window.open(result.url, '_blank', 'noopener,noreferrer')
  } catch {
    notice.value = 'Файл тимчасово недоступний.'
  } finally {
    downloadingId.value = null
  }
}

useHead({ title: `${feedback.value.subject} · Зворотний зв’язок` })
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy feedback-detail">
    <MunicipalityProfileAdminNav />
    <NuxtLink class="back-link" to="/municipality-profile/feedback"><UIcon name="i-lucide-arrow-left" aria-hidden="true" /> До всіх звернень</NuxtLink>
    <header><div><p>{{ feedback.status === 'new' ? 'Нове звернення' : 'Опрацьоване звернення' }}</p><h1>{{ feedback.subject }}</h1><span>Отримано {{ formatDate(feedback.submittedAt) }}</span></div><span :class="['status', `status--${feedback.status}`]">{{ feedback.status === 'new' ? 'Нове' : 'Опрацьоване' }}</span></header>
    <div v-if="notice" class="detail-notice" role="status">{{ notice }}</div>

    <section class="detail-layout">
      <article class="message-card">
        <header><p>Повідомлення</p><h2>{{ feedback.subject }}</h2></header>
        <p class="message-text">{{ feedback.message }}</p>
        <dl><div><dt>Автор</dt><dd>{{ feedback.name }}</dd></div><div><dt>Email</dt><dd><a :href="`mailto:${feedback.email}`">{{ feedback.email }}</a></dd></div></dl>
        <section v-if="feedback.attachments.length" class="attachments"><h3>Додані файли</h3><ul><li v-for="attachment in feedback.attachments" :key="attachment.id"><div><b>{{ attachment.originalName }}</b><span>{{ attachment.mediaType }} · {{ Math.ceil(attachment.sizeBytes / 1024) }} КБ</span></div><button type="button" :disabled="downloadingId === attachment.id" @click="download(attachment.id)">{{ downloadingId === attachment.id ? 'Готуємо…' : 'Завантажити' }}</button></li></ul></section>
      </article>

      <form class="processing-card" @submit.prevent="save">
        <header><p>Опрацювання</p><h2>Стан і службовий коментар</h2></header>
        <label><span>Статус</span><select v-model="draft.status"><option value="new">Нове</option><option value="processed">Опрацьоване</option></select></label>
        <div class="comment-editor"><span>Коментар працівника</span><p>Зафіксуйте результат розгляду або наступний крок.</p><RichTextEditor v-model="draft.staffComment" /></div>
        <button type="submit" :disabled="saving">{{ saving ? 'Збереження…' : 'Зберегти зміни' }}</button>
      </form>
    </section>
  </main>
</template>

<style scoped>
.back-link { display: inline-block; margin-bottom: var(--dv-space-4); color: var(--ui-primary, var(--dv-accent)); font-size: var(--dv-text-xs); font-weight: var(--dv-weight-bold); text-decoration: none; }
.feedback-detail > header { display: flex; gap: var(--dv-space-8); align-items: flex-start; justify-content: space-between; margin-bottom: var(--dv-space-6); }
.feedback-detail > header p,.message-card header p,.processing-card header p { margin: 0; color: var(--ui-primary, var(--dv-accent)); font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); letter-spacing: var(--dv-tracking-caps); text-transform: uppercase; }
.feedback-detail > header h1 { margin: var(--dv-space-2) 0 var(--dv-space-2); font-size: var(--dv-title-page); letter-spacing: var(--dv-tracking-tight); line-height: var(--dv-leading-tight); }
.feedback-detail > header > div > span { color: var(--ui-text-muted, var(--dv-text-muted)); font-size: var(--dv-text-xs); }
.status { flex: 0 0 auto; padding: var(--dv-space-2) var(--dv-space-3); font-size: var(--dv-text-xs); font-weight: var(--dv-weight-bold); }


.detail-layout { display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(300px, .75fr); gap: var(--dv-space-4); align-items: start; }
.message-card,.processing-card { padding: clamp(1.25rem, 3vw, 2rem); background: var(--ui-bg-elevated, var(--dv-surface)); border: var(--dv-border-width) solid var(--ui-border, var(--dv-border)); }
.message-card h2,.processing-card h2 { margin: var(--dv-space-1) 0 var(--dv-space-5); font-size: 1.35rem; letter-spacing: var(--dv-tracking-tight); }
.message-text { min-height: 10rem; margin: 0; padding: var(--dv-space-4) 0; border-block: var(--dv-border-width) solid var(--ui-border, var(--dv-border)); white-space: pre-wrap; line-height: var(--dv-leading-relaxed); }
.message-card dl { display: grid; grid-template-columns: 1fr 1fr; gap: var(--dv-space-4); margin: var(--dv-space-4) 0 0; }
.message-card dt { color: var(--ui-text-muted, var(--dv-text-muted)); font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); text-transform: uppercase; }
.message-card dd { margin: var(--dv-space-1) 0 0; font-size: var(--dv-text-xs); font-weight: var(--dv-weight-bold); }
.message-card dd a { color: var(--ui-primary, var(--dv-accent)); }
.attachments { margin-top: var(--dv-space-6); }
.attachments h3 { font-size: var(--dv-text-sm); }
.attachments ul { display: grid; gap: var(--dv-space-2); margin: 0; padding: 0; list-style: none; }
.attachments li { display: flex; gap: var(--dv-space-4); align-items: center; justify-content: space-between; padding: var(--dv-space-3); background: var(--ui-bg-muted, var(--dv-surface-sunken)); }
.attachments li div { display: grid; gap: var(--dv-space-1); }
.attachments li b { font-size: var(--dv-text-xs); }
.attachments li span { color: var(--ui-text-muted, var(--dv-text-muted)); font-size: var(--dv-text-2xs); }
.attachments button { color: var(--ui-primary, var(--dv-accent)); background: transparent; border: 0; font: inherit; font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); cursor: pointer; }
.processing-card { display: grid; gap: var(--dv-space-4); border-top: .35rem solid var(--ui-primary, var(--dv-accent)); }
.processing-card label { display: grid; gap: var(--dv-space-1); }
.processing-card label > span { font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); }
.processing-card select { width: 100%; padding: var(--dv-space-3); background: var(--ui-bg, var(--dv-surface)); border: var(--dv-border-width) solid var(--ui-border-accented, var(--dv-border)); font: inherit; }
.comment-editor { display: grid; gap: var(--dv-space-1); }
.comment-editor > span { font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); }
.comment-editor > p { margin: 0 0 var(--dv-space-1); color: var(--ui-text-muted, var(--dv-text-muted)); font-size: var(--dv-text-2xs); line-height: var(--dv-leading-snug); }
.processing-card > button { padding: var(--dv-space-3) var(--dv-space-4); color: var(--dv-text-inverse); background: var(--ui-primary, var(--dv-accent)); border: 0; font: inherit; font-weight: var(--dv-weight-bold); }
.detail-notice { margin-bottom: var(--dv-space-4); padding: var(--dv-space-3) var(--dv-space-4); background: var(--ui-bg-elevated, var(--dv-surface)); border-left: .3rem solid var(--ui-primary, var(--dv-accent)); font-size: var(--dv-text-xs); }
@media (max-width: 780px) { .detail-layout { grid-template-columns: 1fr; } }
@media (max-width: 520px) { .feedback-detail > header { flex-direction: column; } .message-card dl { grid-template-columns: 1fr; } .attachments li { align-items: flex-start; flex-direction: column; } }
</style>
