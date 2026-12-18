<script setup lang="ts">
import type { SurveyComment } from '@dosvit/contracts/survey'
import { useAsyncData } from 'nuxt/app'
import { reactive, ref } from 'vue'

import { formatSurveyDateTime } from '../../survey-view'
import { useSurveyClient } from '../../use-survey-client'

const props = defineProps<{ readonly surveyId: string }>()
const client = useSurveyClient()
const newMessage = ref('')
const replyTo = ref<string | null>(null)
const replyMessages = reactive<Record<string, string>>({})
const actionError = ref('')
const saving = ref(false)

const { data, error, pending, refresh } = await useAsyncData(
  `survey-comments:${props.surveyId}`,
  () =>
    client.public.comments.list({
      target: { kind: 'survey', surveyId: props.surveyId },
      page: 1,
      pageSize: 50,
    }),
)

type CommentRow = SurveyComment | SurveyComment['replies'][number]

const createComment = async (parentId: string | null): Promise<void> => {
  const message = (
    parentId ? replyMessages[parentId] : newMessage.value
  )?.trim()
  if (!message) return
  actionError.value = ''
  saving.value = true
  try {
    await client.member.comments.create({
      target: { kind: 'survey', surveyId: props.surveyId },
      parentId,
      message,
    })
    if (parentId) {
      replyMessages[parentId] = ''
      replyTo.value = null
    } else {
      newMessage.value = ''
    }
    await refresh()
  } catch {
    actionError.value =
      'Коментар не надіслано. Для участі потрібно увійти як мешканець громади.'
  } finally {
    saving.value = false
  }
}

const react = async (
  comment: CommentRow,
  reaction: 'like' | 'dislike',
): Promise<void> => {
  actionError.value = ''
  try {
    const target = {
      kind: 'comment' as const,
      surveyId: props.surveyId,
      commentId: comment.id,
    }
    if (comment.reaction === reaction) {
      await client.member.reactions.remove({ target })
    } else {
      await client.member.reactions.set({ target, reaction })
    }
    await refresh()
  } catch {
    actionError.value =
      'Реакцію не збережено. Для участі потрібно увійти як мешканець громади.'
  }
}
</script>

<template>
  <section class="survey-comments" aria-labelledby="survey-comments-title">
    <header>
      <div>
        <p>Розмова громади</p>
        <h2 id="survey-comments-title">Коментарі</h2>
      </div>
      <strong>{{ data?.total ?? 0 }}</strong>
    </header>

    <form class="survey-comments__composer" @submit.prevent="createComment(null)">
      <label for="survey-new-comment">Додати коментар</label>
      <textarea
        id="survey-new-comment"
        v-model="newMessage"
        maxlength="5000"
        rows="3"
        placeholder="Напишіть думку або пропозицію"
      />
      <div>
        <small>Публікуйте лише те, що стосується цього опитування.</small>
        <button type="submit" :disabled="saving || !newMessage.trim()">Надіслати</button>
      </div>
    </form>

    <p v-if="actionError" class="dv-notice is-danger" role="alert">
      {{ actionError }}
    </p>
    <p v-if="pending && !data" aria-live="polite">Завантажуємо коментарі…</p>
    <p v-else-if="error" class="dv-notice is-danger" role="alert">
      Коментарі тимчасово недоступні.
    </p>
    <div v-else-if="!data?.items.length" class="dv-empty">
      <b aria-hidden="true"><Icon name="lucide:message-circle" /></b>
      <p class="dv-empty__text">Поки тихо. Почніть розмову про рішення, яке важливе громаді.</p>
    </div>

    <ol v-else class="survey-comments__thread">
      <li v-for="comment in data.items" :key="comment.id">
        <article>
          <header>
            <b>{{ comment.author.displayName }}</b>
            <time :datetime="comment.createdAt">
              {{ formatSurveyDateTime(comment.createdAt) }}
            </time>
          </header>
          <p>{{ comment.message }}</p>
          <footer>
            <button
              type="button"
              :aria-pressed="comment.reaction === 'like'"
              @click="react(comment, 'like')"
            >
              Підтримую · {{ comment.likesCount }}
            </button>
            <button
              type="button"
              :aria-pressed="comment.reaction === 'dislike'"
              @click="react(comment, 'dislike')"
            >
              Не підтримую · {{ comment.dislikesCount }}
            </button>
            <button type="button" @click="replyTo = replyTo === comment.id ? null : comment.id">
              Відповісти
            </button>
          </footer>
        </article>

        <form
          v-if="replyTo === comment.id"
          class="survey-comments__reply-form"
          @submit.prevent="createComment(comment.id)"
        >
          <label :for="`survey-reply-${comment.id}`">Відповідь</label>
          <textarea
            :id="`survey-reply-${comment.id}`"
            v-model="replyMessages[comment.id]"
            rows="2"
            maxlength="5000"
          />
          <button type="submit" :disabled="saving">Надіслати відповідь</button>
        </form>

        <ol v-if="comment.replies.length" class="survey-comments__replies">
          <li v-for="reply in comment.replies" :key="reply.id">
            <article>
              <header>
                <b>{{ reply.author.displayName }}</b>
                <time :datetime="reply.createdAt">
                  {{ formatSurveyDateTime(reply.createdAt) }}
                </time>
              </header>
              <p>{{ reply.message }}</p>
              <footer>
                <button
                  type="button"
                  :aria-pressed="reply.reaction === 'like'"
                  @click="react(reply, 'like')"
                >
                  Підтримую · {{ reply.likesCount }}
                </button>
                <button
                  type="button"
                  :aria-pressed="reply.reaction === 'dislike'"
                  @click="react(reply, 'dislike')"
                >
                  Не підтримую · {{ reply.dislikesCount }}
                </button>
              </footer>
            </article>
          </li>
        </ol>
      </li>
    </ol>
  </section>
</template>

<style scoped>
.survey-comments {
  display: grid;
  gap: var(--dv-space-5);
}

.survey-comments > header {
  display: flex;
  align-items: end;
  justify-content: space-between;
  padding-bottom: var(--dv-space-5);
  border-bottom: var(--dv-border-width) solid var(--dv-border);
}

.survey-comments > header p,
.survey-comments > header h2 {
  margin: 0;
}

.survey-comments > header p {
  color: var(--dv-accent);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.survey-comments > header h2 {
  margin-top: var(--dv-space-1);
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
}

.survey-comments > header > strong {
  color: var(--dv-accent);
  font-size: 2rem;
}

.survey-comments__composer,
.survey-comments__reply-form {
  display: grid;
  gap: var(--dv-space-2);
  padding: var(--dv-space-4);
  background: var(--dv-surface-sunken);
  border-radius: var(--dv-radius-md);
}

.survey-comments label {
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
}

.survey-comments textarea {
  box-sizing: border-box;
  width: 100%;
  padding: var(--dv-space-3);
  color: inherit;
  background: var(--dv-surface);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: 0.3rem;
  font: inherit;
  resize: vertical;
}

.survey-comments__composer > div {
  display: flex;
  gap: var(--dv-space-4);
  align-items: center;
  justify-content: space-between;
}

.survey-comments__composer small {
  color: var(--dv-text-muted);
}

.survey-comments button {
  padding: var(--dv-space-2) var(--dv-space-3);
  color: inherit;
  background: transparent;
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: 0.28rem;
  font: inherit;
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  cursor: pointer;
}

.survey-comments__composer button,
.survey-comments__reply-form > button {
  color: var(--dv-text-inverse);
  background: var(--dv-text);
  border-color: var(--dv-text);
}

.survey-comments button[aria-pressed='true'] {
  color: var(--dv-text-inverse);
  background: var(--dv-accent);
  border-color: var(--dv-accent);
}

.survey-comments button:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}



.survey-comments__thread,
.survey-comments__replies {
  display: grid;
  gap: 0;
  margin: 0;
  padding: 0;
  list-style: none;
}

.survey-comments__thread > li {
  padding: var(--dv-space-5) 0;
  border-bottom: var(--dv-border-width) solid var(--dv-border);
}

.survey-comments article > header {
  display: flex;
  gap: var(--dv-space-4);
  align-items: baseline;
  justify-content: space-between;
}

.survey-comments time {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-2xs);
}

.survey-comments article > p {
  margin: var(--dv-space-3) 0;
  line-height: var(--dv-leading-normal);
  white-space: pre-wrap;
}

.survey-comments article > footer {
  display: flex;
  flex-wrap: wrap;
  gap: var(--dv-space-2);
}

.survey-comments__reply-form,
.survey-comments__replies {
  margin: var(--dv-space-3) 0 0 var(--dv-space-8);
}

.survey-comments__replies li {
  padding: var(--dv-space-4) 0 var(--dv-space-1) var(--dv-space-4);
  border-left: 0.2rem solid var(--dv-accent);
}


@media (max-width: 560px) {
  .survey-comments__composer > div,
  .survey-comments article > header {
    align-items: flex-start;
    flex-direction: column;
  }

  .survey-comments__reply-form,
  .survey-comments__replies {
    margin-left: var(--dv-space-3);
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
