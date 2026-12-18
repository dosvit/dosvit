<script setup lang="ts">
import type { AppealAdminDetail } from '@dosvit/contracts/appeals'
import { ref } from 'vue'

import { formatAppealBytes } from '../../appeals-view'

type AppealMedia = AppealAdminDetail['media']

const props = defineProps<{
  media: AppealMedia
  download: (relationId: string) => Promise<{ readonly url: string }>
}>()

const downloadError = ref('')
const openingId = ref<string | null>(null)
const files = () => [
  ...(props.media.cover ? [props.media.cover] : []),
  ...props.media.gallery,
  ...props.media.videos,
  ...props.media.documents,
]

const open = async (relationId: string): Promise<void> => {
  openingId.value = relationId
  downloadError.value = ''
  try {
    const result = await props.download(relationId)
    globalThis.open(result.url, '_blank', 'noopener,noreferrer')
  } catch {
    downloadError.value = 'Файл не відкрито. Посилання могло втратити чинність.'
  } finally {
    openingId.value = null
  }
}
</script>

<template>
  <section v-if="files().length" class="appeal-files">
    <h2>Додані матеріали</h2>
    <p v-if="downloadError" class="dv-notice is-danger" role="alert">
      {{ downloadError }}
    </p>
    <ul>
      <li v-for="file in files()" :key="file.relationId">
        <button type="button" :disabled="openingId === file.relationId" @click="open(file.relationId)">
          <span aria-hidden="true"><Icon name="lucide:download" /></span>
          <span>
            <b>{{ file.title ?? file.originalName }}</b>
            <small>{{ file.mediaType }} · {{ formatAppealBytes(file.byteSize) }}</small>
          </span>
        </button>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.appeal-files {
  display: grid;
  gap: var(--dv-space-3);
}

.appeal-files h2 {
  margin: 0;
  font-size: var(--dv-text-xl);
}

.appeal-files ul {
  display: grid;
  gap: var(--dv-space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.appeal-files button {
  display: grid;
  grid-template-columns: 2rem 1fr;
  gap: var(--dv-space-3);
  width: 100%;
  padding: var(--dv-space-3);
  border: var(--dv-border-width) solid var(--dv-border);
  color: inherit;
  background: var(--dv-surface);
  text-align: left;
  cursor: pointer;
  border-radius: var(--dv-radius-md);
}

.appeal-files button:hover:not(:disabled) {
  border-color: var(--dv-border-strong);
}

.appeal-files button > span:first-child {
  display: grid;
  place-items: center;
  color: var(--dv-text-inverse);
  background: var(--dv-surface-inverse);
}

.appeal-files b,
.appeal-files small {
  display: block;
}

.appeal-files small {
  margin-top: var(--dv-space-1);
  color: var(--dv-text-muted);
}



/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
</style>
