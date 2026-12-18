<script setup lang="ts">
import type {
  SurveyAgeBand,
  SurveyGenderResponse,
  SurveyPublicDetail,
} from '@dosvit/contracts/survey'
import { ukrainianPlural } from '@dosvit/localization'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@dosvit/ui/components/select'
import { useAsyncData } from 'nuxt/app'
import { computed, reactive, ref } from 'vue'

import {
  buildSurveyAnswers,
  type SurveyAnswerDraft,
} from '../../survey-submission'
import { useSurveyClient } from '../../use-survey-client'

const props = defineProps<{ readonly survey: SurveyPublicDetail }>()
const maximumSelectionForms = {
  one: 'варіанта',
  few: 'варіантів',
  many: 'варіантів',
} as const
const client = useSurveyClient()
const answers = reactive<SurveyAnswerDraft>({})
const ageBand = ref<SurveyAgeBand>('UNDISCLOSED')
const gender = ref<SurveyGenderResponse>('UNDISCLOSED')
const demographicConsent = ref(false)
const validationMessages = ref<string[]>([])
const submitError = ref('')
const submitting = ref(false)

const {
  data: state,
  error: stateError,
  refresh: refreshState,
} = await useAsyncData(`survey-submission-state:${props.survey.id}`, () =>
  client.member.submissions.state({ surveyId: props.survey.id }),
)

const canAnswer = computed(
  () => state.value?.state === 'not-submitted' && state.value.canSubmit,
)

const multipleAnswer = (questionId: string): readonly string[] => {
  const answer = answers[questionId]
  return Array.isArray(answer) ? answer : []
}

const textAnswer = (questionId: string): string => {
  const answer = answers[questionId]
  return typeof answer === 'string' ? answer : ''
}

const toggleMultiple = (
  questionId: string,
  variantId: string,
  selected: boolean,
): void => {
  const current = multipleAnswer(questionId)
  answers[questionId] = selected
    ? [...new Set([...current, variantId])]
    : current.filter((id) => id !== variantId)
}

const setTextAnswer = (questionId: string, event: Event): void => {
  answers[questionId] = (event.target as HTMLTextAreaElement).value
}

const submit = async (): Promise<void> => {
  submitError.value = ''
  const result = buildSurveyAnswers(props.survey.questions, answers)
  validationMessages.value = result.ok ? [] : result.messages
  if (!result.ok) return
  if (props.survey.collectsDemographics && !demographicConsent.value) {
    validationMessages.value = [
      'Підтвердьте згоду на використання анонімного демографічного зрізу.',
    ]
    return
  }
  submitting.value = true
  try {
    await client.member.submissions.submit({
      surveyId: props.survey.id,
      answers: result.answers,
      demographics: props.survey.collectsDemographics
        ? {
            ageBand: ageBand.value,
            gender: gender.value,
            consentVersion: 'survey-demographics-v1',
          }
        : null,
    })
    await refreshState()
  } catch {
    submitError.value =
      'Відповідь не надіслано. Перевірте, чи опитування ще триває і чи ви не брали участь раніше.'
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <section class="survey-questionnaire" aria-labelledby="survey-questionnaire-title">
    <header>
      <p>Ваш голос</p>
      <h2 id="survey-questionnaire-title">Заповнити опитування</h2>
    </header>

    <div v-if="state?.state === 'submitted'" class="survey-questionnaire__complete">
      <b aria-hidden="true"><Icon name="lucide:circle-check-big" /></b>
      <div>
        <h3>Вашу відповідь враховано</h3>
        <p>Надіслано {{ new Date(state.submission.submittedAt).toLocaleString('uk-UA') }}.</p>
        <NuxtLink
          v-if="state.resultsAvailable"
          :to="`/survey/show/${survey.id}/results`"
        >
          Переглянути результати
          <Icon name="lucide:arrow-right" aria-hidden="true" />
        </NuxtLink>
      </div>
    </div>

    <div v-else-if="stateError" class="survey-questionnaire__member-note">
      <b aria-hidden="true"><Icon name="lucide:info" /></b>
      <div>
        <h3>Участь доступна мешканцям громади</h3>
        <p>Увійдіть через кнопку в шапці сайту та поверніться до опитування.</p>
      </div>
    </div>

    <div
      v-else-if="state?.state === 'not-submitted' && !state.canSubmit"
      class="survey-questionnaire__member-note"
    >
      <b aria-hidden="true"><Icon name="lucide:circle-stop" /></b>
      <div>
        <h3>Відповіді більше не приймаються</h3>
        <p>{{ state.blockReason ?? 'Опитування завершено.' }}</p>
      </div>
    </div>

    <form v-else-if="canAnswer" novalidate @submit.prevent="submit">
      <ol>
        <li
          v-for="(question, index) in survey.questions"
          :key="question.id"
          class="survey-questionnaire__question"
        >
          <fieldset>
            <legend>
              <span>{{ String(index + 1).padStart(2, '0') }}</span>
              {{ question.title }}
            </legend>
            <p v-if="question.type === 'multiple'" class="dv-hint survey-questionnaire__hint">
              Оберіть від {{ question.minimumSelections }} до
              {{ question.maximumSelections }}
              {{
                ukrainianPlural(
                  question.maximumSelections,
                  maximumSelectionForms,
                )
              }}.
            </p>
            <div v-if="question.type === 'single'" class="survey-questionnaire__options">
              <label v-for="variant in question.variants" :key="variant.id">
                <input
                  v-model="answers[question.id]"
                  type="radio"
                  :name="question.id"
                  :value="variant.id"
                />
                <span>{{ variant.title }}</span>
              </label>
            </div>
            <div
              v-else-if="question.type === 'multiple'"
              class="survey-questionnaire__options"
            >
              <label v-for="variant in question.variants" :key="variant.id">
                <input
                  type="checkbox"
                  :checked="multipleAnswer(question.id).includes(variant.id)"
                  @change="
                    toggleMultiple(
                      question.id,
                      variant.id,
                      ($event.target as HTMLInputElement).checked,
                    )
                  "
                />
                <span>{{ variant.title }}</span>
              </label>
            </div>
            <label v-else class="survey-questionnaire__text">
              <span class="sr-only">Ваша відповідь</span>
              <textarea
                :value="textAnswer(question.id)"
                :maxlength="question.maximumLength"
                rows="5"
                placeholder="Напишіть вашу відповідь"
                @input="setTextAnswer(question.id, $event)"
              />
              <small>
                {{ textAnswer(question.id).length }} / {{ question.maximumLength }}
              </small>
            </label>
          </fieldset>
        </li>
      </ol>

      <fieldset v-if="survey.collectsDemographics" class="survey-questionnaire__demographics">
        <legend>Необов’язковий анонімний зріз</legend>
        <p>
          Ці значення зберігаються зі знімком відповіді та показуються лише
          агреговано, коли учасників достатньо для приватності.
        </p>
        <div>
          <span>Вікова група</span>
          <Select v-model="ageBand">
            <SelectTrigger class="w-full" aria-label="Вікова група">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="UP_TO_18">До 18 років</SelectItem>
              <SelectItem value="19_TO_25">19–25 років</SelectItem>
              <SelectItem value="26_TO_40">26–40 років</SelectItem>
              <SelectItem value="41_TO_60">41–60 років</SelectItem>
              <SelectItem value="OVER_60">Понад 60 років</SelectItem>
              <SelectItem value="UNDISCLOSED">Не вказувати</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <span>Гендер</span>
          <Select v-model="gender">
            <SelectTrigger class="w-full" aria-label="Гендер">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="FEMALE">Жінка</SelectItem>
              <SelectItem value="MALE">Чоловік</SelectItem>
              <SelectItem value="OTHER">Інше</SelectItem>
              <SelectItem value="UNDISCLOSED">Не вказувати</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <label class="survey-questionnaire__consent">
          <input v-model="demographicConsent" type="checkbox" />
          <span>Погоджуюся на анонімне агреговане використання цих значень.</span>
        </label>
      </fieldset>

      <div v-if="validationMessages.length" class="dv-notice is-danger" role="alert">
        <strong>Перевірте відповіді:</strong>
        <ul>
          <li v-for="message in validationMessages" :key="message">{{ message }}</li>
        </ul>
      </div>
      <p v-if="submitError" class="dv-notice is-danger" role="alert">
        {{ submitError }}
      </p>
      <button type="submit" :disabled="submitting">
        {{ submitting ? 'Надсилаємо…' : 'Надіслати відповіді' }}
      </button>
    </form>
  </section>
</template>

<style scoped>
.survey-questionnaire {
  display: grid;
  gap: var(--dv-space-6);
  padding: var(--dv-section-gap);
  background: var(--dv-warning-soft);
  border-top: 0.45rem solid var(--dv-accent);
  border-radius: var(--dv-radius-md);
}

.survey-questionnaire > header p,
.survey-questionnaire > header h2,
.survey-questionnaire__complete h3,
.survey-questionnaire__complete p,
.survey-questionnaire__member-note h3,
.survey-questionnaire__member-note p {
  margin: 0;
}

.survey-questionnaire > header p {
  color: var(--dv-accent);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.survey-questionnaire > header h2 {
  margin-top: var(--dv-space-1);
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
  line-height: var(--dv-leading-tight);
}

.survey-questionnaire__complete,
.survey-questionnaire__member-note {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: var(--dv-space-4);
  padding: var(--dv-space-5);
  background: var(--dv-surface);
  border-radius: var(--dv-radius-md);
}

.survey-questionnaire__complete > b,
.survey-questionnaire__member-note > b {
  display: grid;
  place-items: center;
  width: 2.6rem;
  height: 2.6rem;
  color: var(--dv-text-inverse);
  background: var(--dv-text);
  border-radius: 50%;
}

.survey-questionnaire__complete p,
.survey-questionnaire__member-note p {
  margin-top: var(--dv-space-1);
  color: var(--dv-text-muted);
}

.survey-questionnaire__complete a {
  display: inline-block;
  margin-top: var(--dv-space-3);
  color: var(--dv-accent);
  font-weight: var(--dv-weight-bold);
}

.survey-questionnaire form,
.survey-questionnaire form > ol {
  display: grid;
  gap: var(--dv-space-4);
}

.survey-questionnaire form > ol {
  margin: 0;
  padding: 0;
  list-style: none;
}

.survey-questionnaire__question {
  padding: var(--dv-space-5);
  background: var(--dv-surface);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: var(--dv-radius-md);
}

.survey-questionnaire fieldset {
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}

.survey-questionnaire legend {
  margin-bottom: var(--dv-space-4);
  font-size: var(--dv-text-md);
  font-weight: var(--dv-weight-bold);
  line-height: var(--dv-leading-snug);
}

.survey-questionnaire legend > span {
  margin-right: var(--dv-space-3);
  color: var(--dv-accent);
  font-size: var(--dv-text-2xs);
}

.survey-questionnaire__hint {
  margin: -var(--dv-space-2) 0 var(--dv-space-3);
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
}

.survey-questionnaire__options {
  display: grid;
  gap: var(--dv-space-2);
}

.survey-questionnaire__options label,
.survey-questionnaire__consent {
  display: flex;
  gap: var(--dv-space-3);
  align-items: flex-start;
  padding: var(--dv-space-3);
  cursor: pointer;
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: 0.35rem;
}

.survey-questionnaire input[type='radio'],
.survey-questionnaire input[type='checkbox'] {
  width: 1.05rem;
  height: 1.05rem;
  margin-top: var(--dv-space-1);
  accent-color: var(--dv-accent);
}

.survey-questionnaire__text {
  display: grid;
  gap: var(--dv-space-1);
}

.survey-questionnaire textarea,
.survey-questionnaire select {
  box-sizing: border-box;
  width: 100%;
  padding: var(--dv-space-3);
  color: inherit;
  background: var(--dv-surface);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: 0.3rem;
  font: inherit;
}

.survey-questionnaire__text small {
  color: var(--dv-text-muted);
  text-align: right;
}

.survey-questionnaire__demographics {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--dv-space-4);
  padding: var(--dv-space-5) !important;
  background: var(--dv-surface);
  border-radius: var(--dv-radius-md);
}

.survey-questionnaire__demographics legend,
.survey-questionnaire__demographics > p,
.survey-questionnaire__consent {
  grid-column: 1 / -1;
}

.survey-questionnaire__demographics > p {
  margin: 0;
  color: var(--dv-text-muted);
  font-size: var(--dv-text-sm);
}

.survey-questionnaire__demographics > label > span:first-child {
  display: block;
  margin-bottom: var(--dv-space-1);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
}





.survey-questionnaire form > button {
  justify-self: start;
  padding: var(--dv-space-3) var(--dv-space-5);
  color: var(--dv-text-inverse);
  background: var(--dv-accent);
  border: 0;
  border-radius: 0.3rem;
  font: inherit;
  font-weight: var(--dv-weight-bold);
  cursor: pointer;
}

.survey-questionnaire form > button:disabled {
  cursor: wait;
  opacity: 0.65;
}


.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

@media (max-width: 640px) {
  .survey-questionnaire__demographics {
    grid-template-columns: 1fr;
  }

  .survey-questionnaire__demographics legend,
  .survey-questionnaire__demographics > p,
  .survey-questionnaire__consent {
    grid-column: auto;
  }
}

/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
</style>
