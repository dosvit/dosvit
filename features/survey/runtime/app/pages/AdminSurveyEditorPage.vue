<script setup lang="ts">
import {
  type SurveyAdminDetail,
  type SurveyCreate,
  type SurveyQuestionType,
  surveyCreateSchema,
} from '@dosvit/contracts/survey'
import { ukrainianPlural } from '@dosvit/localization'
import RichTextEditor from '@dosvit/rich-text/vue'
import { navigateTo, useAsyncData, useRoute } from 'nuxt/app'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import {
  createEmptySurvey,
  createSurveyQuestion,
  normalizeSurveyPositions,
  surveyDetailToDraft,
} from '../../survey-form'
import {
  formatSurveyDateTime,
  surveyIsoDateTime,
  surveyLifecycleLabels,
  surveyLocalDateTime,
  surveyVisibilityLabels,
} from '../../survey-view'
import { useSurveyClient } from '../../use-survey-client'
import SurveyAdminNav from '../components/SurveyAdminNav.vue'

const route = useRoute()
const byteForms = {
  one: 'байт',
  few: 'байти',
  many: 'байтів',
} as const
const client = useSurveyClient()
const surveyId =
  typeof route.params.surveyId === 'string' ? route.params.surveyId : null
const isCreating = surveyId === null

const { data: initial, error: loadError } = await useAsyncData(
  `survey-admin-editor:${surveyId ?? 'new'}`,
  async () => {
    const [references, survey] = await Promise.all([
      client.admin.references({}),
      surveyId
        ? client.admin.surveys.get({ id: surveyId })
        : Promise.resolve(null),
    ])
    return { references, survey }
  },
)

const initialSurvey = initial.value?.survey ?? null
const current = ref<SurveyAdminDetail | null>(initialSurvey)
const draft = ref<SurveyCreate>(
  initialSurvey
    ? surveyDetailToDraft(initialSurvey)
    : createEmptySurvey(
        initial.value?.references.categories.find((item) => item.isActive)?.id,
      ),
)
const scheduleStartsAt = ref(
  surveyLocalDateTime(current.value?.startsAt ?? null),
)
const scheduleEndsAt = ref(surveyLocalDateTime(current.value?.endsAt ?? null))
const startEndsAt = ref(surveyLocalDateTime(current.value?.endsAt ?? null))
const finishReason = ref('')
const archiveReason = ref('')
const validationMessages = ref<string[]>([])
const actionError = ref('')
const actionMessage = ref('')
const saving = ref(false)
const uploading = ref(false)

const readOnly = computed(
  () => current.value !== null && current.value.lifecycle !== 'draft',
)
const snapshot = (): string => JSON.stringify(draft.value)
const savedSnapshot = ref(snapshot())
const hasChanges = computed(
  () => !readOnly.value && snapshot() !== savedSnapshot.value,
)

const activeCategories = computed(() =>
  (initial.value?.references.categories ?? []).filter(
    (item) => item.isActive || item.id === draft.value.categoryId,
  ),
)

const setCurrent = (survey: SurveyAdminDetail): void => {
  current.value = survey
  draft.value = surveyDetailToDraft(survey)
  savedSnapshot.value = snapshot()
  scheduleStartsAt.value = surveyLocalDateTime(survey.startsAt)
  scheduleEndsAt.value = surveyLocalDateTime(survey.endsAt)
  startEndsAt.value = surveyLocalDateTime(survey.endsAt)
}

const save = async (): Promise<void> => {
  normalizeSurveyPositions(draft.value)
  validationMessages.value = []
  actionError.value = ''
  actionMessage.value = ''
  const parsed = surveyCreateSchema.safeParse(draft.value)
  if (!parsed.success) {
    validationMessages.value = parsed.error.issues.map(
      (issue) => `${issue.path.join('.') || 'форма'}: ${issue.message}`,
    )
    return
  }
  saving.value = true
  try {
    const saved = isCreating
      ? await client.admin.surveys.create(parsed.data)
      : await client.admin.surveys.updateDraft({
          id: surveyId,
          expectedRevision: current.value?.revision ?? 0,
          ...parsed.data,
        })
    setCurrent(saved)
    actionMessage.value = 'Чернетку збережено.'
    if (isCreating) await navigateTo(`/survey/${saved.id}`)
  } catch {
    actionError.value =
      'Чернетку не збережено. Перевірте питання, категорію, документи або оновіть запис після конфлікту.'
  } finally {
    saving.value = false
  }
}

const runLifecycle = async (
  operation: (survey: SurveyAdminDetail) => Promise<SurveyAdminDetail>,
  success: string,
): Promise<void> => {
  if (!current.value) return
  actionError.value = ''
  actionMessage.value = ''
  saving.value = true
  try {
    setCurrent(await operation(current.value))
    actionMessage.value = success
  } catch {
    actionError.value =
      'Перехід не виконано. Перевірте стан, дати та чи не змінив запис інший редактор.'
  } finally {
    saving.value = false
  }
}

const schedule = (): Promise<void> =>
  runLifecycle(
    (survey) =>
      client.admin.surveys.schedule({
        id: survey.id,
        expectedRevision: survey.revision,
        startsAt: surveyIsoDateTime(scheduleStartsAt.value),
        endsAt: surveyIsoDateTime(scheduleEndsAt.value),
      }),
    'Опитування заплановано.',
  )

const startNow = (): Promise<void> =>
  runLifecycle(
    (survey) =>
      client.admin.surveys.startNow({
        id: survey.id,
        expectedRevision: survey.revision,
        endsAt: surveyIsoDateTime(startEndsAt.value),
      }),
    'Опитування розпочато.',
  )

const toggleVisibility = (): Promise<void> =>
  runLifecycle(
    (survey) =>
      survey.visibility === 'public'
        ? client.admin.surveys.hide({
            id: survey.id,
            expectedRevision: survey.revision,
          })
        : client.admin.surveys.show({
            id: survey.id,
            expectedRevision: survey.revision,
          }),
    current.value?.visibility === 'public'
      ? 'Опитування приховано.'
      : 'Опитування показано.',
  )

const finish = (): Promise<void> =>
  runLifecycle(
    (survey) =>
      client.admin.surveys.finishNow({
        id: survey.id,
        expectedRevision: survey.revision,
        reason: finishReason.value.trim(),
      }),
    'Опитування завершено достроково.',
  )

const archive = (): Promise<void> =>
  runLifecycle(
    (survey) =>
      client.admin.surveys.archive({
        id: survey.id,
        expectedRevision: survey.revision,
        reason: archiveReason.value.trim() || null,
      }),
    'Опитування переміщено в архів.',
  )

const addQuestion = (type: SurveyQuestionType = 'single'): void => {
  draft.value.questions.push(
    createSurveyQuestion(type, draft.value.questions.length * 10),
  )
}

const removeQuestion = (index: number): void => {
  if (draft.value.questions.length <= 1) return
  draft.value.questions.splice(index, 1)
  normalizeSurveyPositions(draft.value)
}

const moveQuestion = (index: number, direction: -1 | 1): void => {
  const next = index + direction
  if (next < 0 || next >= draft.value.questions.length) return
  const [question] = draft.value.questions.splice(index, 1)
  if (question) draft.value.questions.splice(next, 0, question)
  normalizeSurveyPositions(draft.value)
}

const changeQuestionType = (index: number, event: Event): void => {
  const type = (event.target as HTMLSelectElement).value as SurveyQuestionType
  const previous = draft.value.questions[index]
  if (!previous || previous.type === type) return
  draft.value.questions[index] = {
    ...createSurveyQuestion(type, previous.position),
    ...(previous.id ? { id: previous.id } : {}),
    title: previous.title,
  }
}

const addVariant = (questionIndex: number): void => {
  const question = draft.value.questions[questionIndex]
  if (!question || question.type === 'text') return
  question.variants.push({
    title: '',
    position: question.variants.length * 10,
  })
  if (question.type === 'multiple') {
    question.maximumSelections = Math.min(
      question.maximumSelections,
      question.variants.length,
    )
  }
}

const removeVariant = (questionIndex: number, variantIndex: number): void => {
  const question = draft.value.questions[questionIndex]
  if (!question || question.type === 'text' || question.variants.length <= 2)
    return
  question.variants.splice(variantIndex, 1)
  normalizeSurveyPositions(draft.value)
  if (question.type === 'multiple') {
    question.maximumSelections = Math.min(
      question.maximumSelections,
      question.variants.length,
    )
    question.minimumSelections = Math.min(
      question.minimumSelections,
      question.maximumSelections,
    )
  }
}

const toggleDocument = (id: string, selected: boolean): void => {
  draft.value.relatedDocumentIds = selected
    ? [...new Set([...draft.value.relatedDocumentIds, id])]
    : draft.value.relatedDocumentIds.filter((item) => item !== id)
}

const uploadAttachment = async (event: Event): Promise<void> => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || !current.value) return
  uploading.value = true
  actionError.value = ''
  try {
    const object = await client.uploadObject(file)
    const saved = await client.admin.attachments.bind({
      surveyId: current.value.id,
      objectId: object.id,
      title: file.name.slice(0, 300),
      position: current.value.attachments.length * 10,
      expectedRevision: current.value.revision,
    })
    setCurrent(saved)
    actionMessage.value = 'Файл додано.'
  } catch {
    actionError.value =
      'Файл не додано. Перевірте формат, розмір і доступність сховища Survey.'
  } finally {
    uploading.value = false
  }
}

const unbindAttachment = async (attachmentId: string): Promise<void> => {
  if (!current.value || !globalThis.confirm('Прибрати файл з опитування?'))
    return
  actionError.value = ''
  try {
    setCurrent(
      await client.admin.attachments.unbind({
        surveyId: current.value.id,
        attachmentId,
        expectedRevision: current.value.revision,
      }),
    )
    actionMessage.value = 'Файл від’єднано.'
  } catch {
    actionError.value = 'Файл не від’єднано. Оновіть запис і повторіть.'
  }
}

const beforeUnload = (event: BeforeUnloadEvent): void => {
  if (hasChanges.value) event.preventDefault()
}
onBeforeRouteLeave(
  () =>
    !hasChanges.value ||
    globalThis.confirm('Є незбережені зміни. Залишити сторінку?'),
)
onMounted(() => globalThis.addEventListener('beforeunload', beforeUnload))
onBeforeUnmount(() =>
  globalThis.removeEventListener('beforeunload', beforeUnload),
)
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy survey-editor">
    <SurveyAdminNav :survey-id="current?.id ?? null" />
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">Опитування</p>
        <h1 class="dv-page-header__title">{{ isCreating ? 'Нова чернетка' : current?.title ?? 'Редагування' }}</h1>
        <span class="dv-page-header__lead" v-if="current">
          {{ surveyLifecycleLabels[current.lifecycle] }} ·
          {{ surveyVisibilityLabels[current.visibility] }}
        </span>
        <span v-else>Створіть питання, збережіть чернетку, а потім додайте файли й розклад.</span>
      </div>
      <UButton to="/survey" color="neutral" variant="ghost">До списку</UButton>
    </header>

    <UAlert v-if="loadError" color="error" title="Опитування не завантажено" />
    <UAlert
      v-if="readOnly"
      color="warning"
      title="Структуру зафіксовано"
      description="Після планування питання й варіанти не редагуються. Доступні публікація, завершення, результати, коментарі та файли."
    />
    <UAlert
      v-if="validationMessages.length"
      color="error"
      title="Перевірте форму"
      :description="validationMessages.join(' · ')"
    />
    <UAlert v-if="actionError" color="error" title="Дію не виконано" :description="actionError" />
    <UAlert v-if="actionMessage" color="success" title="Готово" :description="actionMessage" />

    <form v-if="!loadError" class="dv-form survey-editor__form" @submit.prevent="save">
      <UCard>
        <template #header><h2>Основне</h2></template>
        <div class="dv-grid survey-editor__grid">
          <UFormField label="Назва" required class="wide">
            <UInput v-model="draft.title" maxlength="100" :disabled="readOnly" />
          </UFormField>
          <UFormField label="Категорія" required>
            <select
              v-model="draft.categoryId"
              aria-label="Категорія опитування"
              :disabled="readOnly"
            >
              <option value="" disabled>Оберіть категорію</option>
              <option v-for="category in activeCategories" :key="category.id" :value="category.id">
                {{ category.name }}{{ category.isActive ? '' : ' · архів' }}
              </option>
            </select>
          </UFormField>
          <div class="survey-editor__switches">
            <UCheckbox v-model="draft.commentsEnabled" label="Дозволити коментарі" :disabled="readOnly" />
            <UCheckbox
              v-model="draft.collectsDemographics"
              label="Збирати анонімний демографічний зріз"
              :disabled="readOnly"
            />
          </div>
        </div>
      </UCard>

      <UCard>
        <template #header><h2>Опис</h2></template>
        <UFormField label="Контекст і мета" required>
          <RichTextEditor v-model="draft.description" :disabled="readOnly" />
        </UFormField>
      </UCard>

      <UCard>
        <template #header>
          <div class="survey-editor__card-header">
            <div>
              <h2>Питання</h2>
              <p>Одне, кілька або вільна текстова відповідь.</p>
            </div>
            <UButton v-if="!readOnly" type="button" color="neutral" variant="soft" @click="addQuestion()">
              Додати питання
            </UButton>
          </div>
        </template>
        <ol class="survey-editor__questions">
          <li v-for="(question, questionIndex) in draft.questions" :key="question.id ?? questionIndex">
            <fieldset :disabled="readOnly">
              <legend>Питання {{ questionIndex + 1 }}</legend>
              <div class="survey-editor__question-toolbar">
                <select :value="question.type" aria-label="Тип питання" @change="changeQuestionType(questionIndex, $event)">
                  <option value="single">Один варіант</option>
                  <option value="multiple">Кілька варіантів</option>
                  <option value="text">Текстова відповідь</option>
                </select>
                <UButton type="button" aria-label="Перемістити питання вище" icon="i-lucide-arrow-up" size="sm" color="neutral" variant="ghost" :disabled="questionIndex === 0" @click="moveQuestion(questionIndex, -1)" />
                <UButton type="button" aria-label="Перемістити питання нижче" icon="i-lucide-arrow-down" size="sm" color="neutral" variant="ghost" :disabled="questionIndex === draft.questions.length - 1" @click="moveQuestion(questionIndex, 1)" />
                <UButton type="button" size="sm" color="error" variant="ghost" :disabled="draft.questions.length <= 1" @click="removeQuestion(questionIndex)">Прибрати</UButton>
              </div>
              <UFormField label="Текст питання" required>
                <UInput v-model="question.title" maxlength="500" />
              </UFormField>

              <div v-if="question.type !== 'text'" class="survey-editor__variants">
                <label>Варіанти відповіді</label>
                <div v-for="(variant, variantIndex) in question.variants" :key="variant.id ?? variantIndex">
                  <span>{{ variantIndex + 1 }}</span>
                  <UInput v-model="variant.title" maxlength="300" placeholder="Назва варіанта" />
                  <UButton type="button" size="sm" color="error" variant="ghost" :disabled="question.variants.length <= 2" @click="removeVariant(questionIndex, variantIndex)">Прибрати</UButton>
                </div>
                <UButton type="button" size="sm" color="neutral" variant="soft" @click="addVariant(questionIndex)">
                  Додати варіант
                </UButton>
              </div>
              <div v-if="question.type === 'multiple'" class="survey-editor__selection-bounds">
                <UFormField label="Мінімум виборів">
                  <UInput v-model.number="question.minimumSelections" type="number" min="1" :max="question.variants.length" />
                </UFormField>
                <UFormField label="Максимум виборів">
                  <UInput v-model.number="question.maximumSelections" type="number" min="1" :max="question.variants.length" />
                </UFormField>
              </div>
              <UFormField v-if="question.type === 'text'" label="Максимум символів">
                <UInput v-model.number="question.maximumLength" type="number" min="1" max="5000" />
              </UFormField>
            </fieldset>
          </li>
        </ol>
      </UCard>

      <UCard>
        <template #header>
          <div class="survey-editor__card-header">
            <div>
              <h2>Пов’язані документи</h2>
              <p>На публічній сторінці показуються лише доступні документи.</p>
            </div>
          </div>
        </template>
        <div class="dv-file-list survey-editor__documents">
          <UCheckbox
            v-for="document in initial?.references.documents ?? []"
            :key="document.id"
            :model-value="draft.relatedDocumentIds.includes(document.id)"
            :label="document.title"
            :description="`${document.type.title}${document.number ? ` · № ${document.number}` : ''}`"
            :disabled="readOnly"
            @update:model-value="toggleDocument(document.id, Boolean($event))"
          />
        </div>
      </UCard>

      <div v-if="!readOnly" class="survey-editor__save">
        <UButton type="button" color="neutral" variant="outline" to="/survey">Скасувати</UButton>
        <UButton type="submit" :loading="saving">{{ isCreating ? 'Створити чернетку' : 'Зберегти чернетку' }}</UButton>
      </div>
    </form>

    <UCard v-if="current" class="survey-editor__attachments">
      <template #header>
        <div class="survey-editor__card-header">
          <div>
            <h2>Матеріали</h2>
            <p>До 10 готових об’єктів зі сховища Survey.</p>
          </div>
          <label class="survey-editor__file-button">
            {{ uploading ? 'Завантаження…' : 'Додати файл' }}
            <input type="file" :disabled="uploading || current.attachments.length >= 10" @change="uploadAttachment" />
          </label>
        </div>
      </template>
      <ul v-if="current.attachments.length">
        <li v-for="attachment in current.attachments" :key="attachment.id">
          <div>
            <b>{{ attachment.title ?? attachment.object.originalName }}</b>
            <small>{{ attachment.object.mediaType }} · {{ attachment.object.sizeBytes }} {{ ukrainianPlural(attachment.object.sizeBytes, byteForms) }}</small>
          </div>
          <a :href="attachment.object.downloadUrl" target="_blank" rel="noopener">Відкрити</a>
          <UButton type="button" size="sm" color="error" variant="ghost" @click="unbindAttachment(attachment.id)">
            Від’єднати
          </UButton>
        </li>
      </ul>
      <UEmpty v-else icon="i-lucide-paperclip" title="Матеріалів ще немає" description="Додайте програму, довідку або інший файл до опитування." />
    </UCard>

    <UCard v-if="current" class="survey-editor__lifecycle">
      <template #header>
        <div class="survey-editor__card-header">
          <div>
            <h2>Публікація й життєвий цикл</h2>
            <p>{{ surveyLifecycleLabels[current.lifecycle] }} · {{ surveyVisibilityLabels[current.visibility] }}</p>
          </div>
          <UButton
            v-if="current.lifecycle !== 'archived'"
            type="button"
            color="neutral"
            :variant="current.visibility === 'public' ? 'outline' : 'solid'"
            :loading="saving"
            @click="toggleVisibility"
          >
            {{ current.visibility === 'public' ? 'Приховати' : 'Показати' }}
          </UButton>
        </div>
      </template>

      <div class="survey-editor__lifecycle-grid">
        <section v-if="current.lifecycle === 'draft'">
          <h3>Запланувати</h3>
          <label>Початок<input v-model="scheduleStartsAt" type="datetime-local" /></label>
          <label>Завершення<input v-model="scheduleEndsAt" type="datetime-local" /></label>
          <UButton type="button" :disabled="!scheduleStartsAt || !scheduleEndsAt" :loading="saving" @click="schedule">
            Запланувати
          </UButton>
        </section>
        <section v-if="current.lifecycle === 'draft' || current.lifecycle === 'scheduled'">
          <h3>Розпочати зараз</h3>
          <label>Приймати відповіді до<input v-model="startEndsAt" type="datetime-local" /></label>
          <UButton type="button" color="success" :disabled="!startEndsAt" :loading="saving" @click="startNow">
            Розпочати
          </UButton>
        </section>
        <section v-if="current.lifecycle === 'active'">
          <h3>Завершити достроково</h3>
          <label>Причина<textarea v-model="finishReason" maxlength="500" rows="3" /></label>
          <UButton type="button" color="warning" :disabled="!finishReason.trim()" :loading="saving" @click="finish">
            Завершити
          </UButton>
        </section>
        <section v-if="current.lifecycle !== 'archived'">
          <h3>Архівувати</h3>
          <label>Причина (необов’язково)<textarea v-model="archiveReason" maxlength="500" rows="3" /></label>
          <UButton type="button" color="error" variant="outline" :loading="saving" @click="archive">
            В архів
          </UButton>
        </section>
      </div>

      <footer>
        <span>Початок: {{ formatSurveyDateTime(current.startsAt) }}</span>
        <span>Завершення: {{ formatSurveyDateTime(current.endsAt) }}</span>
        <UButton v-if="current.lifecycle !== 'draft'" :to="`/survey/${current.id}/results`" color="neutral" variant="soft">
          Результати й участь
        </UButton>
      </footer>
    </UCard>
  </main>
</template>

<style scoped>

.survey-editor > header,
.survey-editor__card-header {
  display: flex;
  gap: var(--dv-space-5);
  align-items: end;
  justify-content: space-between;
}

.survey-editor > header p,
.survey-editor > header h1,
.survey-editor > header span,
.survey-editor h2,
.survey-editor__card-header p {
  margin: 0;
}

.survey-editor > header p {
  color: var(--ui-primary);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.survey-editor > header h1 {
  margin: var(--dv-space-1) 0;
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
  line-height: var(--dv-leading-tight);
}

.survey-editor > header span,
.survey-editor__card-header p {
  color: var(--ui-text-muted);
}

.survey-editor__form {
  display: grid;
  gap: var(--dv-space-4);
}

.survey-editor__grid {
  display: grid;
  grid-template-columns: 1.4fr 0.8fr;
  gap: var(--dv-space-4);
}

.survey-editor__grid .wide {
  grid-column: 1 / -1;
}

.survey-editor select,
.survey-editor__lifecycle input,
.survey-editor__lifecycle textarea {
  box-sizing: border-box;
  width: 100%;
  min-height: 2.35rem;
  padding: var(--dv-space-2);
  color: var(--ui-text);
  background: var(--ui-bg);
  border: var(--dv-border-width) solid var(--ui-border);
  border-radius: 0.35rem;
  font: inherit;
}

.survey-editor__switches {
  display: grid;
  gap: var(--dv-space-3);
  align-content: center;
}

.survey-editor__card-header {
  align-items: center;
}

.survey-editor__card-header p {
  margin-top: var(--dv-space-1);
  font-size: var(--dv-text-xs);
}

.survey-editor__questions {
  display: grid;
  gap: var(--dv-space-4);
  margin: 0;
  padding: 0;
  list-style: none;
}

.survey-editor__questions fieldset {
  display: grid;
  gap: var(--dv-space-4);
  padding: var(--dv-space-4);
  border: var(--dv-border-width) solid var(--ui-border);
  border-radius: 0.55rem;
}

.survey-editor__questions legend {
  padding: 0 var(--dv-space-2);
  font-weight: var(--dv-weight-bold);
}

.survey-editor__question-toolbar {
  display: grid;
  grid-template-columns: minmax(180px, 1fr) auto auto auto;
  gap: var(--dv-space-1);
}

.survey-editor__variants {
  display: grid;
  gap: var(--dv-space-2);
}

.survey-editor__variants > label {
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
}

.survey-editor__variants > div {
  display: grid;
  grid-template-columns: 1.5rem minmax(0, 1fr) auto;
  gap: var(--dv-space-2);
  align-items: center;
}

.survey-editor__variants > div > span {
  color: var(--ui-text-muted);
  font-size: var(--dv-text-xs);
  text-align: center;
}

.survey-editor__variants > :last-child {
  justify-self: start;
}

.survey-editor__selection-bounds {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--dv-space-3);
}

.survey-editor__documents {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: var(--dv-space-3);
}

.survey-editor__documents :deep([data-slot='description']) {
  color: var(--dv-text-subtle);
}

/*
 * A disabled row is faded to 75% by Nuxt UI, and subtle ink behind that fade
 * measured 3.55:1. Page ink survives it at about 7:1 and still reads as
 * disabled, because the fade is what carries that meaning.
 */
.survey-editor__documents :deep([data-slot='description'].cursor-not-allowed) {
  color: var(--dv-text);
}

.survey-editor__save {
  position: sticky;
  bottom: 0.75rem;
  z-index: 3;
  display: flex;
  gap: var(--dv-space-2);
  justify-content: flex-end;
  padding: var(--dv-space-3);
  background: color-mix(in srgb, var(--ui-bg) 94%, transparent);
  border: var(--dv-border-width) solid var(--ui-border);
  border-radius: 0.55rem;
}

.survey-editor__file-button {
  display: inline-flex;
  padding: var(--dv-space-2) var(--dv-space-3);
  color: var(--dv-text-inverse);
  background: var(--ui-primary);
  border-radius: 0.4rem;
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  cursor: pointer;
}

.survey-editor__file-button input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
}

.survey-editor__attachments ul {
  display: grid;
  gap: var(--dv-space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.survey-editor__attachments li {
  display: grid;
  grid-template-columns: 1fr auto auto;
  gap: var(--dv-space-3);
  align-items: center;
  padding: var(--dv-space-3);
  border: var(--dv-border-width) solid var(--ui-border);
  border-radius: 0.4rem;
}

.survey-editor__attachments li > div {
  display: grid;
}

.survey-editor__attachments small {
  color: var(--ui-text-muted);
}

.survey-editor__attachments a {
  color: var(--ui-primary);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
}

.survey-editor__lifecycle-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: var(--dv-space-3);
}

.survey-editor__lifecycle-grid section {
  display: grid;
  gap: var(--dv-space-2);
  align-content: start;
  padding: var(--dv-space-4);
  background: var(--ui-bg-elevated);
  border: var(--dv-border-width) solid var(--ui-border);
  border-radius: 0.45rem;
}

.survey-editor__lifecycle-grid h3 {
  margin: 0;
}

.survey-editor__lifecycle-grid label {
  display: grid;
  gap: var(--dv-space-1);
  color: var(--ui-text-muted);
  font-size: var(--dv-text-xs);
}

.survey-editor__lifecycle-grid :deep(button) {
  justify-self: start;
}

.survey-editor__lifecycle > footer {
  display: flex;
  flex-wrap: wrap;
  gap: var(--dv-space-3);
  align-items: center;
  margin-top: var(--dv-space-4);
  padding-top: var(--dv-space-3);
  color: var(--ui-text-muted);
  border-top: var(--dv-border-width) solid var(--ui-border);
  font-size: var(--dv-text-xs);
}

.survey-editor__lifecycle > footer :deep(a) {
  margin-left: auto;
}

@media (max-width: 740px) {
  .survey-editor > header,
  .survey-editor__card-header {
    align-items: flex-start;
    flex-direction: column;
  }

  .survey-editor__grid,
  .survey-editor__selection-bounds,
  .survey-editor__documents,
  .survey-editor__lifecycle-grid {
    grid-template-columns: 1fr;
  }

  .survey-editor__grid .wide {
    grid-column: auto;
  }

  .survey-editor__question-toolbar {
    grid-template-columns: 1fr auto auto;
  }

  .survey-editor__question-toolbar :deep(button:last-child) {
    grid-column: 1 / -1;
  }

  .survey-editor__attachments li {
    grid-template-columns: 1fr;
  }
}
</style>
