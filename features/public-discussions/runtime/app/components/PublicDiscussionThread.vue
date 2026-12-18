<script setup lang="ts">
import type {
  PublicDiscussionComment,
  PublicDiscussionCommentTarget,
} from '@dosvit/contracts/public-discussions'
import { useAsyncData } from 'nuxt/app'
import { computed, ref } from 'vue'

import { formatDiscussionDate } from '../../public-discussions-view'
import { usePublicDiscussionsClient } from '../../use-public-discussions-client'
import PublicDiscussionReactionBar from './PublicDiscussionReactionBar.vue'

const props = defineProps<{
  readonly target: PublicDiscussionCommentTarget
  readonly title?: string
  readonly participationOpen?: boolean
}>()

const client = usePublicDiscussionsClient()
const targetKey = `${props.target.kind}-${props.target.id}`
const { data, error, pending, refresh } = await useAsyncData(
  `public-discussions-comments-${targetKey}`,
  () => client.comments.list({ target: props.target, page: 1, pageSize: 50 }),
)
const message = ref('')
const replyTo = ref<PublicDiscussionComment | null>(null)
const saving = ref(false)
const saveError = ref('')
const comments = computed(() => data.value?.items ?? [])

async function submit(): Promise<void> {
  const normalized = message.value.trim()
  if (!normalized) return
  saving.value = true
  saveError.value = ''
  try {
    await client.comments.create({
      target: props.target,
      parentId: replyTo.value?.id ?? null,
      message: normalized,
    })
    message.value = ''
    replyTo.value = null
    await refresh()
  } catch {
    saveError.value =
      'Коментар не опубліковано. Для участі увійдіть в обліковий запис цієї громади.'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <section class="thread" :aria-labelledby="`thread-title-${targetKey}`">
    <header>
      <p>Долучіться до розмови</p>
      <h2 :id="`thread-title-${targetKey}`">
        {{ title ?? 'Коментарі' }}
        <span>{{ data?.total ?? 0 }}</span>
      </h2>
    </header>

    <form
      v-if="participationOpen !== false"
      class="dv-form thread__form"
      @submit.prevent="submit"
    >
      <div v-if="replyTo" class="thread__reply-note">
        Відповідь для {{ replyTo.actor.displayName }}
        <button type="button" @click="replyTo = null">Скасувати</button>
      </div>
      <label :for="`comment-${targetKey}`">Ваш коментар</label>
      <textarea
        :id="`comment-${targetKey}`"
        v-model="message"
        rows="4"
        maxlength="5000"
        placeholder="Поясніть свою думку по суті матеріалу"
      />
      <div>
        <small>{{ message.length }} / 5000</small>
        <button type="submit" :disabled="saving || !message.trim()">
          {{ saving ? 'Публікуємо…' : 'Опублікувати' }}
        </button>
      </div>
      <p v-if="saveError" class="dv-notice is-danger" role="alert">
        {{ saveError }}
      </p>
    </form>
    <p v-else class="thread__closed">
      Прийом нових коментарів і реакцій завершено. Опублікована розмова
      залишається доступною для перегляду.
    </p>

    <p v-if="pending" class="dv-state">Завантажуємо обговорення…</p>
    <p v-else-if="error" class="dv-notice is-danger" role="alert">
      Коментарі зараз недоступні. Спробуйте оновити сторінку пізніше.
    </p>
    <p v-else-if="comments.length === 0" class="dv-state">
      Тут ще немає коментарів. Почніть змістовну розмову.
    </p>

    <ol v-else class="thread__list">
      <li v-for="comment in comments" :key="comment.id">
        <article class="dv-card comment">
          <header>
            <strong>{{ comment.actor.displayName }}</strong>
            <time :datetime="comment.createdAt">
              {{ formatDiscussionDate(comment.createdAt) }}
            </time>
          </header>
          <p v-if="comment.moderation === 'visible'">{{ comment.message }}</p>
          <p v-else class="comment__hidden">Коментар приховано модератором.</p>
          <footer v-if="comment.moderation === 'visible'">
            <PublicDiscussionReactionBar
              compact
              :target="{ kind: 'comment', id: comment.id }"
              :reaction="comment.reaction"
              :likes-count="comment.likesCount"
              :dislikes-count="comment.dislikesCount"
              :readonly="participationOpen === false"
            />
            <button type="button" @click="replyTo = comment">Відповісти</button>
          </footer>
        </article>
        <ol v-if="comment.replies.length" class="thread__replies">
          <li v-for="reply in comment.replies" :key="reply.id">
            <article class="dv-card comment comment--reply">
              <header>
                <strong>{{ reply.actor.displayName }}</strong>
                <time :datetime="reply.createdAt">
                  {{ formatDiscussionDate(reply.createdAt) }}
                </time>
              </header>
              <p v-if="reply.moderation === 'visible'">{{ reply.message }}</p>
              <p v-else class="comment__hidden">Коментар приховано модератором.</p>
              <PublicDiscussionReactionBar
                v-if="reply.moderation === 'visible'"
                compact
                :target="{ kind: 'comment', id: reply.id }"
                :reaction="reply.reaction"
                :likes-count="reply.likesCount"
                :dislikes-count="reply.dislikesCount"
                :readonly="participationOpen === false"
              />
            </article>
          </li>
        </ol>
      </li>
    </ol>
  </section>
</template>

<style scoped>
.thread {
  display: grid;
  gap: var(--dv-space-6);
}

.thread > header p {
  margin: 0 0 var(--dv-space-1);
  color: var(--dv-accent);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.thread h2 {
  margin: 0;
  color: var(--dv-text);
  font-size: var(--dv-title-page);
}

.thread h2 span {
  color: var(--dv-text-muted);
  font-size: 0.75em;
}

.thread__form {
  display: grid;
  gap: var(--dv-space-3);
  padding: clamp(1rem, 3vw, 1.5rem);
  border-radius: 1rem;
  background: var(--dv-surface-sunken);
}

.thread__form label {
  color: var(--dv-text);
  font-weight: var(--dv-weight-bold);
}

.thread__form textarea {
  width: 100%;
  padding: var(--dv-space-4);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: 0.65rem;
  color: var(--dv-text);
  background: var(--dv-surface);
  font: inherit;
  resize: vertical;
}

.thread__form > div:last-of-type {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--dv-space-4);
}

.thread__form button,
.comment footer > button,
.thread__reply-note button {
  border: 0;
  color: var(--dv-text-inverse);
  background: var(--dv-surface-inverse);
  font: inherit;
  font-weight: var(--dv-weight-bold);
  cursor: pointer;
}

.thread__form > div > button {
  padding: var(--dv-space-3) var(--dv-space-4);
  border-radius: 0.65rem;
}

.thread__form button:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.thread__reply-note {
  display: flex;
  justify-content: space-between;
  color: var(--dv-text-subtle);
  font-size: var(--dv-text-sm);
}

.thread__reply-note button,
.comment footer > button {
  padding: 0;
  color: var(--dv-text);
  background: transparent;
}

.thread__closed {
  margin: 0;
  padding: var(--dv-space-4);
  border-left: 4px solid var(--dv-accent);
  color: var(--dv-text-muted);
  background: var(--dv-warning-soft);
  border-radius: var(--dv-radius-md);
}



.thread__list,
.thread__replies {
  display: grid;
  gap: var(--dv-space-4);
  margin: 0;
  padding: 0;
  list-style: none;
}

.thread__replies {
  margin: 0.8rem 0 0 var(--dv-section-gap);
}

.comment {
  display: grid;
  gap: var(--dv-space-3);
  padding: var(--dv-space-5);
}

.comment--reply {
  background: var(--dv-info-soft);
}

.comment header,
.comment footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--dv-space-4);
}

.comment time {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
}

.comment p {
  margin: 0;
  color: var(--dv-text);
  line-height: var(--dv-leading-normal);
  white-space: pre-wrap;
}

.comment .comment__hidden {
  color: var(--dv-text-muted);
  font-style: italic;
}

@media (max-width: 36rem) {
  .comment header,
  .comment footer {
    align-items: flex-start;
    flex-direction: column;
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
