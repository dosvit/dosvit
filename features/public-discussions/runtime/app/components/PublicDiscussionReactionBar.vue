<script setup lang="ts">
import type {
  PublicDiscussionReaction,
  PublicDiscussionReactionTarget,
} from '@dosvit/contracts/public-discussions'
import { ref, watch } from 'vue'

import { usePublicDiscussionsClient } from '../../use-public-discussions-client'

const props = defineProps<{
  readonly target: PublicDiscussionReactionTarget
  readonly reaction: PublicDiscussionReaction
  readonly likesCount: number
  readonly dislikesCount: number
  readonly compact?: boolean
  readonly readonly?: boolean
}>()

const client = usePublicDiscussionsClient()
const current = ref(props.reaction)
const likes = ref(props.likesCount)
const dislikes = ref(props.dislikesCount)
const busy = ref(false)
const errorMessage = ref('')

watch(
  () => [props.reaction, props.likesCount, props.dislikesCount] as const,
  ([reaction, likesCount, dislikesCount]) => {
    current.value = reaction
    likes.value = likesCount
    dislikes.value = dislikesCount
  },
)

async function choose(reaction: 'like' | 'dislike'): Promise<void> {
  busy.value = true
  errorMessage.value = ''
  try {
    const result =
      current.value === reaction
        ? await client.comments.removeReaction({ target: props.target })
        : await client.comments.react({ target: props.target, reaction })
    current.value = result.reaction
    likes.value = result.likesCount
    dislikes.value = result.dislikesCount
  } catch {
    errorMessage.value =
      'Реакцію не збережено. Увійдіть як учасник цієї громади та спробуйте ще раз.'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="reaction" :class="{ 'reaction--compact': compact }">
    <div class="reaction__buttons" aria-label="Оцініть матеріал">
      <button
        type="button"
        :aria-pressed="current === 'like'"
        :disabled="busy || readonly"
        @click="choose('like')"
      >
        <span aria-hidden="true"><Icon name="lucide:thumbs-up" /></span>
        Підтримую
        <strong>{{ likes }}</strong>
      </button>
      <button
        type="button"
        :aria-pressed="current === 'dislike'"
        :disabled="busy || readonly"
        @click="choose('dislike')"
      >
        <span aria-hidden="true"><Icon name="lucide:thumbs-down" /></span>
        Не підтримую
        <strong>{{ dislikes }}</strong>
      </button>
    </div>
    <p v-if="errorMessage" class="dv-notice is-danger" role="alert">
      {{ errorMessage }}
    </p>
  </div>
</template>

<style scoped>
.reaction__buttons {
  display: flex;
  flex-wrap: wrap;
  gap: var(--dv-space-2);
}

.reaction button {
  display: inline-flex;
  align-items: center;
  gap: var(--dv-space-2);
  padding: var(--dv-space-3) var(--dv-space-4);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: 0.7rem;
  color: var(--dv-text);
  background: var(--dv-surface);
  font: inherit;
  cursor: pointer;
}

.reaction button[aria-pressed='true'] {
  border-color: var(--dv-accent);
  color: var(--dv-text);
  background: var(--dv-accent-soft);
}

.reaction button:disabled {
  cursor: wait;
  opacity: 0.6;
}

.reaction--compact button {
  padding: var(--dv-space-2) var(--dv-space-3);
  font-size: var(--dv-text-sm);
}



/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
</style>
