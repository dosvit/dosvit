<script setup lang="ts">
import type { SurveyContractClient } from '@dosvit/contracts/survey'
import { ukrainianPlural } from '@dosvit/localization'
import { useAsyncData, useRoute } from 'nuxt/app'
import { ref } from 'vue'
import { formatSurveyDateTime } from '../../survey-view'
import { useSurveyClient } from '../../use-survey-client'
import SurveyAdminNav from '../components/SurveyAdminNav.vue'

const route = useRoute()
const commentForms = {
  one: 'коментар',
  few: 'коментарі',
  many: 'коментарів',
} as const
const reactionForms = {
  one: 'реакція',
  few: 'реакції',
  many: 'реакцій',
} as const
const client = useSurveyClient()
const surveyId =
  typeof route.params.surveyId === 'string' ? route.params.surveyId : ''
const query = ref('')
const moderation = ref<'visible' | 'hidden' | 'all'>('all')
const page = ref(1)
const actionError = ref('')
const selectedCommentId = ref<string | null>(null)
const reactionFilter = ref<'like' | 'dislike' | 'all'>('all')
type ReactionList = Awaited<
  ReturnType<SurveyContractClient['admin']['comments']['reactions']>
>
const reactions = ref<ReactionList | null>(null)
const reactionsPending = ref(false)

const { data, error, pending, refresh } = await useAsyncData(
  `survey-admin-comments:${surveyId}`,
  async () => {
    const [survey, comments] = await Promise.all([
      client.admin.surveys.get({ id: surveyId }),
      client.admin.comments.list({
        target: { kind: 'survey', surveyId },
        ...(moderation.value === 'all' ? {} : { moderation: moderation.value }),
        query: query.value.trim(),
        page: page.value,
        pageSize: 50,
      }),
    ])
    return { survey, comments }
  },
)

const apply = async (): Promise<void> => {
  page.value = 1
  await refresh()
}

const moderate = async (comment: {
  readonly id: string
  readonly revision: number
  readonly moderation: 'visible' | 'hidden'
}): Promise<void> => {
  actionError.value = ''
  try {
    await client.admin.comments.moderate({
      commentId: comment.id,
      expectedRevision: comment.revision,
      moderation: comment.moderation === 'visible' ? 'hidden' : 'visible',
    })
    await refresh()
  } catch {
    actionError.value =
      'Стан коментаря не змінено. Оновіть список і повторіть дію.'
  }
}

const loadReactions = async (commentId: string): Promise<void> => {
  selectedCommentId.value = commentId
  reactionsPending.value = true
  actionError.value = ''
  try {
    reactions.value = await client.admin.comments.reactions({
      target: { kind: 'comment', surveyId, commentId },
      ...(reactionFilter.value === 'all'
        ? {}
        : { reaction: reactionFilter.value }),
      page: 1,
      pageSize: 50,
    })
  } catch {
    reactions.value = null
    actionError.value = 'Реакції не завантажено.'
  } finally {
    reactionsPending.value = false
  }
}
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy survey-admin-comments">
    <SurveyAdminNav :survey-id="surveyId" />
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">Модерація</p>
        <h1 class="dv-page-header__title">Коментарі</h1>
        <span class="dv-page-header__lead">{{ data?.survey.title ?? 'Опитування' }}</span>
      </div>
      <UButton :to="`/survey/${surveyId}/results`" color="neutral" variant="ghost">
        До результатів
      </UButton>
    </header>

    <UAlert v-if="error" color="error" title="Коментарі не завантажено" />
    <UAlert v-if="actionError" color="error" title="Дію не виконано" :description="actionError" />

    <UCard>
      <form class="dv-filter-bar survey-admin-comments__filters" @submit.prevent="apply">
        <UFormField label="Пошук">
          <UInput v-model="query" type="search" maxlength="200" placeholder="Автор або текст" />
        </UFormField>
        <UFormField label="Модерація">
          <select v-model="moderation" aria-label="Стан модерації">
            <option value="all">Усі</option>
            <option value="visible">Видимі</option>
            <option value="hidden">Приховані</option>
          </select>
        </UFormField>
        <UButton type="submit" :loading="pending">Застосувати</UButton>
      </form>
    </UCard>

    <div class="dv-layout survey-admin-comments__layout">
      <section aria-labelledby="survey-admin-comments-title">
        <header>
          <h2 id="survey-admin-comments-title">Гілки обговорення</h2>
          <span>
            {{ data?.comments.total ?? 0 }}
            {{
              ukrainianPlural(data?.comments.total ?? 0, commentForms)
            }}
          </span>
        </header>
        <ol v-if="data?.comments.items.length">
          <li v-for="comment in data.comments.items" :key="comment.id">
            <article :data-hidden="comment.moderation === 'hidden'">
              <header>
                <div><b>{{ comment.actor.displayName }}</b><small>{{ comment.actor.id }}</small></div>
                <time :datetime="comment.createdAt">{{ formatSurveyDateTime(comment.createdAt) }}</time>
              </header>
              <p>{{ comment.message }}</p>
              <footer>
                <span>{{ comment.likesCount }} підтримали · {{ comment.dislikesCount }} не підтримали</span>
                <UButton size="sm" color="neutral" variant="ghost" @click="loadReactions(comment.id)">
                  Хто реагував
                </UButton>
                <UButton
                  size="sm"
                  :color="comment.moderation === 'visible' ? 'error' : 'success'"
                  variant="soft"
                  @click="moderate(comment)"
                >
                  {{ comment.moderation === 'visible' ? 'Приховати' : 'Показати' }}
                </UButton>
              </footer>
            </article>
            <ol v-if="comment.replies.length" class="survey-admin-comments__replies">
              <li v-for="reply in comment.replies" :key="reply.id">
                <article :data-hidden="reply.moderation === 'hidden'">
                  <header>
                    <div><b>{{ reply.actor.displayName }}</b><small>{{ reply.actor.id }}</small></div>
                    <time :datetime="reply.createdAt">{{ formatSurveyDateTime(reply.createdAt) }}</time>
                  </header>
                  <p>{{ reply.message }}</p>
                  <footer>
                    <span>
                      {{ reply.likesCount }} / {{ reply.dislikesCount }}
                      {{
                        ukrainianPlural(
                          reply.likesCount + reply.dislikesCount,
                          reactionForms,
                        )
                      }}
                    </span>
                    <UButton size="sm" color="neutral" variant="ghost" @click="loadReactions(reply.id)">Реакції</UButton>
                    <UButton
                      size="sm"
                      :color="reply.moderation === 'visible' ? 'error' : 'success'"
                      variant="soft"
                      @click="moderate(reply)"
                    >
                      {{ reply.moderation === 'visible' ? 'Приховати' : 'Показати' }}
                    </UButton>
                  </footer>
                </article>
              </li>
            </ol>
          </li>
        </ol>
        <UEmpty v-else icon="i-lucide-message-circle" title="Коментарів за цими умовами немає" />
      </section>

      <aside aria-labelledby="survey-reactions-title">
        <header>
          <div>
            <h2 id="survey-reactions-title">Реакції</h2>
            <span v-if="selectedCommentId">До обраного коментаря</span>
          </div>
          <select
            v-model="reactionFilter"
            :disabled="!selectedCommentId"
            aria-label="Фільтр реакцій"
            @change="selectedCommentId && loadReactions(selectedCommentId)"
          >
            <option value="all">Усі</option>
            <option value="like">Підтримали</option>
            <option value="dislike">Не підтримали</option>
          </select>
        </header>
        <p v-if="reactionsPending">Завантажуємо…</p>
        <ul v-else-if="reactions?.items.length">
          <li v-for="reaction in reactions.items" :key="`${reaction.actor.id}:${reaction.reaction}`">
            <div><b>{{ reaction.actor.displayName }}</b><small>{{ reaction.actor.id }}</small></div>
            <span :data-reaction="reaction.reaction">
              {{ reaction.reaction === 'like' ? 'Підтримує' : 'Не підтримує' }}
            </span>
          </li>
        </ul>
        <UEmpty
          v-else
          icon="i-lucide-thumbs-up"
          :title="selectedCommentId ? 'Реакцій немає' : 'Оберіть коментар'"
          description="Тут буде видно авторів реакцій для модерації."
        />
      </aside>
    </div>
  </main>
</template>

<style scoped>

.survey-admin-comments > header,
.survey-admin-comments__layout > section > header,
.survey-admin-comments__layout > aside > header {
  display: flex;
  gap: var(--dv-space-5);
  align-items: end;
  justify-content: space-between;
}

.survey-admin-comments > header p,
.survey-admin-comments > header h1,
.survey-admin-comments > header span,
.survey-admin-comments h2 {
  margin: 0;
}

.survey-admin-comments > header p {
  color: var(--ui-primary);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.survey-admin-comments > header h1 {
  margin: var(--dv-space-1) 0;
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
}

.survey-admin-comments > header span,
.survey-admin-comments__layout header span {
  color: var(--ui-text-muted);
}

.survey-admin-comments__filters {
  display: grid;
  grid-template-columns: 1fr 0.5fr auto;
  gap: var(--dv-space-3);
  align-items: end;
}

.survey-admin-comments select {
  box-sizing: border-box;
  width: 100%;
  min-height: 2.35rem;
  padding: var(--dv-space-2);
  color: var(--ui-text);
  background: var(--ui-bg);
  border: var(--dv-border-width) solid var(--ui-border);
  border-radius: 0.35rem;
}



.survey-admin-comments__layout > section,
.survey-admin-comments__layout > aside {
  display: grid;
  gap: var(--dv-space-3);
}

.survey-admin-comments__layout > section > ol,
.survey-admin-comments__replies,
.survey-admin-comments__layout aside ul {
  display: grid;
  gap: var(--dv-space-3);
  margin: 0;
  padding: 0;
  list-style: none;
}

.survey-admin-comments article {
  padding: var(--dv-space-4);
  background: var(--ui-bg);
  border: var(--dv-border-width) solid var(--ui-border);
  border-radius: 0.45rem;
}

.survey-admin-comments article[data-hidden='true'] {
  background: repeating-linear-gradient(
    -45deg,
    var(--ui-bg-elevated),
    var(--ui-bg-elevated) 7px,
    var(--ui-bg) 7px,
    var(--ui-bg) 14px
  );
  opacity: 0.7;
}

.survey-admin-comments article > header {
  display: flex;
  gap: var(--dv-space-4);
  align-items: start;
  justify-content: space-between;
}

.survey-admin-comments article > header > div {
  display: grid;
  gap: var(--dv-space-1);
}

.survey-admin-comments article small,
.survey-admin-comments time,
.survey-admin-comments article footer > span {
  color: var(--ui-text-muted);
  font-size: var(--dv-text-2xs);
}

.survey-admin-comments article > p {
  margin: var(--dv-space-3) 0;
  line-height: var(--dv-leading-normal);
  white-space: pre-wrap;
}

.survey-admin-comments article > footer {
  display: flex;
  flex-wrap: wrap;
  gap: var(--dv-space-1);
  align-items: center;
}

.survey-admin-comments article footer > span {
  margin-right: auto;
}

.survey-admin-comments__replies {
  margin: var(--dv-space-2) 0 0 var(--dv-space-8);
}

.survey-admin-comments__replies article {
  border-left: 0.25rem solid var(--ui-primary);
}

.survey-admin-comments__layout > aside {
  position: sticky;
  top: 1rem;
  padding: var(--dv-space-4);
  background: var(--ui-bg);
  border: var(--dv-border-width) solid var(--ui-border);
  border-radius: 0.55rem;
}

.survey-admin-comments__layout > aside > header {
  align-items: center;
}

.survey-admin-comments__layout > aside > header span {
  font-size: var(--dv-text-2xs);
}

.survey-admin-comments__layout aside ul li {
  display: flex;
  gap: var(--dv-space-2);
  align-items: center;
  justify-content: space-between;
  padding: var(--dv-space-2) 0;
  border-bottom: var(--dv-border-width) solid var(--ui-border);
}

.survey-admin-comments__layout aside ul li > div {
  display: grid;
}

.survey-admin-comments__layout aside ul li > span {
  padding: var(--dv-space-1) var(--dv-space-2);
  color: var(--dv-text-inverse);
  background: var(--dv-surface-inverse);
  border-radius: 999px;
  font-size: var(--dv-text-2xs);
}

.survey-admin-comments__layout aside ul li > span[data-reaction='dislike'] {
  background: var(--dv-accent);
}

@media (max-width: 850px) {


  .survey-admin-comments__layout > aside {
    position: static;
  }
}

@media (max-width: 620px) {
  .survey-admin-comments > header {
    align-items: flex-start;
    flex-direction: column;
  }

  .survey-admin-comments__filters {
    grid-template-columns: 1fr;
  }

  .survey-admin-comments__replies {
    margin-left: var(--dv-space-3);
  }
}
</style>
