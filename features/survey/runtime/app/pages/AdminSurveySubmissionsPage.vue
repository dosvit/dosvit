<script setup lang="ts">
import { ukrainianPlural } from '@dosvit/localization'
import { useAsyncData, useRoute } from 'nuxt/app'
import { computed, ref } from 'vue'
import { formatSurveyDateTime } from '../../survey-view'
import { useSurveyClient } from '../../use-survey-client'
import SurveyAdminNav from '../components/SurveyAdminNav.vue'

const route = useRoute()
const submittedResponseForms = {
  one: 'подана відповідь',
  few: 'подані відповіді',
  many: 'поданих відповідей',
} as const
const client = useSurveyClient()
const surveyId =
  typeof route.params.surveyId === 'string' ? route.params.surveyId : ''
const participantQuery = ref('')
const textQuery = ref('')
const page = ref(1)
const textPage = ref(1)

const { data, error, pending, refresh } = await useAsyncData(
  `survey-admin-submissions:${surveyId}`,
  async () => {
    const [survey, submissions] = await Promise.all([
      client.admin.surveys.get({ id: surveyId }),
      client.admin.results.submissions({
        surveyId,
        query: participantQuery.value.trim(),
        page: page.value,
        pageSize: 50,
      }),
    ])
    return { survey, submissions }
  },
)

const textQuestions = computed(
  () =>
    data.value?.survey.questions.filter(
      (question) => question.type === 'text',
    ) ?? [],
)
const selectedTextQuestionId = ref(textQuestions.value[0]?.id ?? '')

const {
  data: textAnswers,
  error: textError,
  pending: textPending,
  refresh: refreshText,
} = await useAsyncData(`survey-admin-text-answers:${surveyId}`, () =>
  selectedTextQuestionId.value
    ? client.admin.results.textAnswers({
        surveyId,
        questionId: selectedTextQuestionId.value,
        query: textQuery.value.trim(),
        page: textPage.value,
        pageSize: 50,
      })
    : Promise.resolve(null),
)

const selectedQuestion = computed(() =>
  textQuestions.value.find(
    (question) => question.id === selectedTextQuestionId.value,
  ),
)

const searchParticipants = async (): Promise<void> => {
  page.value = 1
  await refresh()
}

const searchTexts = async (): Promise<void> => {
  textPage.value = 1
  await refreshText()
}

const selectQuestion = async (): Promise<void> => {
  textPage.value = 1
  textQuery.value = ''
  await refreshText()
}
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy survey-submissions">
    <SurveyAdminNav :survey-id="surveyId" />
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">Чутливі дані</p>
        <h1 class="dv-page-header__title">Учасники й відповіді</h1>
        <span class="dv-page-header__lead">{{ data?.survey.title ?? 'Опитування' }}</span>
      </div>
      <UButton :to="`/survey/${surveyId}/results`" color="neutral" variant="ghost">
        До результатів
      </UButton>
    </header>

    <UAlert
      color="warning"
      title="Працюйте лише з необхідними даними"
      description="Імена учасників і вільні відповіді доступні адміністраторам окремо від публічних агрегатів. Не копіюйте їх у відкриті матеріали."
    />
    <UAlert v-if="error" color="error" title="Список учасників не завантажено" />

    <UCard>
      <template #header>
        <div class="survey-submissions__card-header">
          <div>
            <h2>Учасники</h2>
            <p>
              {{ data?.submissions.total ?? 0 }}
              {{
                ukrainianPlural(
                  data?.submissions.total ?? 0,
                  submittedResponseForms,
                )
              }}
            </p>
          </div>
          <form @submit.prevent="searchParticipants">
            <UInput v-model="participantQuery" type="search" maxlength="200" placeholder="Пошук учасника" />
            <UButton type="submit" :loading="pending">Знайти</UButton>
          </form>
        </div>
      </template>
      <div v-if="data?.submissions.items.length" class="dv-table-scroll survey-submissions__table-wrap">
        <table>
          <thead><tr><th>Учасник</th><th>Подано</th><th>Демографічний знімок</th></tr></thead>
          <tbody>
            <tr v-for="submission in data.submissions.items" :key="submission.id">
              <td><b>{{ submission.actor.displayName }}</b><small>{{ submission.actor.id }}</small></td>
              <td>{{ formatSurveyDateTime(submission.submittedAt) }}</td>
              <td>
                <span v-if="submission.demographics">
                  {{ submission.demographics.ageBand }} · {{ submission.demographics.gender }}
                </span>
                <span v-else>Не збирався</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <UEmpty v-else icon="i-lucide-users" title="Відповідей ще немає" />
    </UCard>

    <UCard>
      <template #header>
        <div class="survey-submissions__card-header">
          <div>
            <h2>Вільні текстові відповіді</h2>
            <p>Пошук виконується лише в обраному питанні.</p>
          </div>
          <form v-if="textQuestions.length" @submit.prevent="searchTexts">
            <select v-model="selectedTextQuestionId" aria-label="Текстове питання" @change="selectQuestion">
              <option v-for="question in textQuestions" :key="question.id" :value="question.id">
                {{ question.title }}
              </option>
            </select>
            <UInput v-model="textQuery" type="search" maxlength="200" placeholder="Пошук у відповідях" />
            <UButton type="submit" :loading="textPending">Знайти</UButton>
          </form>
        </div>
      </template>
      <UAlert v-if="textError" color="error" title="Тексти не завантажено" />
      <ol v-else-if="textAnswers?.items.length" class="survey-submissions__answers">
        <li v-for="answer in textAnswers.items" :key="answer.answerId">
          <blockquote>{{ answer.text }}</blockquote>
          <footer>
            <b>{{ answer.actor.displayName }}</b>
            <span>{{ formatSurveyDateTime(answer.submittedAt) }}</span>
          </footer>
        </li>
      </ol>
      <UEmpty
        v-else
        icon="i-lucide-message-square-text"
        :title="selectedQuestion ? 'Текстових відповідей немає' : 'В опитуванні немає текстових питань'"
      />
    </UCard>
  </main>
</template>

<style scoped>

.survey-submissions > header,
.survey-submissions__card-header {
  display: flex;
  gap: var(--dv-space-5);
  align-items: end;
  justify-content: space-between;
}

.survey-submissions > header p,
.survey-submissions > header h1,
.survey-submissions > header span,
.survey-submissions__card-header h2,
.survey-submissions__card-header p {
  margin: 0;
}

.survey-submissions > header p {
  color: var(--ui-primary);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.survey-submissions > header h1 {
  margin: var(--dv-space-1) 0;
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
}

.survey-submissions > header span,
.survey-submissions__card-header p {
  color: var(--ui-text-muted);
}

.survey-submissions__card-header {
  align-items: center;
}

.survey-submissions__card-header form {
  display: flex;
  gap: var(--dv-space-2);
}

.survey-submissions__card-header select {
  min-width: 210px;
  padding: var(--dv-space-2);
  color: var(--ui-text);
  background: var(--ui-bg);
  border: var(--dv-border-width) solid var(--ui-border);
  border-radius: 0.35rem;
}

.survey-submissions__table-wrap {
  overflow-x: auto;
}

.survey-submissions table {
  width: 100%;
  border-collapse: collapse;
}

.survey-submissions th,
.survey-submissions td {
  padding: var(--dv-space-3);
  text-align: left;
  border-bottom: var(--dv-border-width) solid var(--ui-border);
}

.survey-submissions th {
  color: var(--ui-text-muted);
  font-size: var(--dv-text-2xs);
  text-transform: uppercase;
}

.survey-submissions td {
  font-size: var(--dv-text-xs);
}

.survey-submissions td:first-child {
  display: grid;
  gap: var(--dv-space-1);
}

.survey-submissions td small,
.survey-submissions td span {
  color: var(--ui-text-muted);
}

.survey-submissions__answers {
  display: grid;
  gap: var(--dv-space-3);
  margin: 0;
  padding: 0;
  list-style: none;
}

.survey-submissions__answers li {
  padding: var(--dv-space-4);
  background: var(--ui-bg-elevated);
  border-left: 0.3rem solid var(--ui-primary);
}

.survey-submissions__answers blockquote {
  margin: 0;
  line-height: var(--dv-leading-normal);
  white-space: pre-wrap;
}

.survey-submissions__answers footer {
  display: flex;
  gap: var(--dv-space-4);
  justify-content: space-between;
  margin-top: var(--dv-space-3);
  color: var(--ui-text-muted);
  font-size: var(--dv-text-xs);
}

@media (max-width: 760px) {
  .survey-submissions > header,
  .survey-submissions__card-header {
    align-items: flex-start;
    flex-direction: column;
  }

  .survey-submissions__card-header form {
    flex-wrap: wrap;
    width: 100%;
  }
}
</style>
