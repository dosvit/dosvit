<script setup lang="ts">
import type { TiptapDocument } from '@dosvit/contracts/rich-text'
import RichTextEditor from '@dosvit/rich-text/vue'
import { useAsyncData } from 'nuxt/app'
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'

import { useBroadcastsClient } from '../../use-broadcasts-client'

const client = useBroadcastsClient()
const { data: initialData, error: loadError } = await useAsyncData(
  'broadcasts-admin-about',
  async () => {
    const [board, surveillance] = await Promise.all([
      client.about({ kind: 'board_meeting' }),
      client.about({ kind: 'surveillance' }),
    ])
    return { board, surveillance }
  },
)

const fallbackDocument: TiptapDocument = {
  type: 'doc',
  content: [{ type: 'paragraph' }],
}
const draft = reactive<{
  board: TiptapDocument
  surveillance: TiptapDocument
}>({
  board: structuredClone(initialData.value?.board.body ?? fallbackDocument),
  surveillance: structuredClone(
    initialData.value?.surveillance.body ?? fallbackDocument,
  ),
})
const savedSnapshot = ref(JSON.stringify(draft))
const saving = ref(false)
const saveError = ref('')
const saved = ref(false)
const hasChanges = computed(() => JSON.stringify(draft) !== savedSnapshot.value)

async function save(): Promise<void> {
  saving.value = true
  saveError.value = ''
  saved.value = false
  try {
    const sections = await client.admin.updateAbout({
      sections: [
        { kind: 'board_meeting', body: draft.board },
        { kind: 'surveillance', body: draft.surveillance },
      ],
    })
    const board = sections.find((section) => section.kind === 'board_meeting')
    const surveillance = sections.find(
      (section) => section.kind === 'surveillance',
    )
    if (!board || !surveillance) {
      throw new Error('Incomplete About response')
    }
    draft.board = structuredClone(board.body)
    draft.surveillance = structuredClone(surveillance.body)
    savedSnapshot.value = JSON.stringify(draft)
    saved.value = true
  } catch {
    saveError.value =
      'Не вдалося зберегти описи. Обидва розділи залишилися без змін.'
  } finally {
    saving.value = false
  }
}

function shouldLeave(): boolean {
  return (
    !hasChanges.value ||
    globalThis.confirm('Є незбережені зміни. Залишити сторінку без збереження?')
  )
}

function beforeUnload(event: BeforeUnloadEvent): void {
  if (!hasChanges.value) {
    return
  }
  event.preventDefault()
}

onBeforeRouteLeave(() => shouldLeave())
onMounted(() => globalThis.addEventListener('beforeunload', beforeUnload))
onBeforeUnmount(() =>
  globalThis.removeEventListener('beforeunload', beforeUnload),
)
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy broadcast-about-form">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">Пояснення для мешканців</p>
        <h1 class="dv-page-header__title">Про розділи</h1>
        <span class="dv-page-header__lead">
          Обидва описи зберігаються разом і з’являються у відповідних
          публічних розділах.
        </span>
      </div>
      <UButton to="/broadcasts" color="neutral" variant="ghost" leading-icon="i-lucide-arrow-left">
        До трансляцій
      </UButton>
    </header>

    <UAlert
      v-if="loadError || !initialData"
      color="error"
      variant="subtle"
      title="Описи не завантажено"
      description="Не вдалося отримати поточні тексти."
    />

    <form v-else @submit.prevent="save">
      <section>
        <div class="section-heading">
          <span>01</span>
          <div>
            <h2>Засідання ради</h2>
            <p>Вступний текст над записами засідань і фільтрами.</p>
          </div>
        </div>
        <RichTextEditor v-model="draft.board" />
      </section>

      <section>
        <div class="section-heading">
          <span>02</span>
          <div>
            <h2>Оглядові камери</h2>
            <p>Пояснення до публічних оглядових трансляцій громади.</p>
          </div>
        </div>
        <RichTextEditor v-model="draft.surveillance" />
      </section>

      <footer>
        <div aria-live="polite">
          <UAlert
            v-if="saveError"
            color="error"
            variant="subtle"
            title="Не збережено"
            :description="saveError"
          />
          <UAlert
            v-else-if="saved"
            color="success"
            variant="subtle"
            title="Описи збережено"
            description="Обидва публічні розділи оновлено."
          />
        </div>
        <UButton
          type="submit"
          size="lg"
          :loading="saving"
          :disabled="!hasChanges"
        >
          Зберегти обидва описи
        </UButton>
      </footer>
    </form>
  </main>
</template>

<style scoped>

header {
  display: flex;
  gap: var(--dv-space-6);
  align-items: flex-start;
  justify-content: space-between;
  margin-bottom: var(--dv-space-8);
}

header p {
  margin: 0 0 var(--dv-space-2);
  color: var(--ui-primary);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

header h1 {
  margin: 0;
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
  line-height: var(--dv-leading-tight);
}

header span {
  display: block;
  max-width: 680px;
  margin-top: var(--dv-space-3);
  color: var(--ui-text-muted);
}

form {
  display: grid;
  gap: var(--dv-space-5);
}

section {
  display: grid;
  grid-template-columns: minmax(220px, 0.38fr) minmax(0, 1fr);
  gap: var(--dv-space-8);
  padding: var(--dv-space-8);
  background: var(--ui-bg);
  border: var(--dv-border-width) solid var(--ui-border);
  border-radius: var(--ui-radius);
}

.section-heading {
  display: flex;
  gap: var(--dv-space-4);
}

.section-heading > span {
  display: grid;
  width: 34px;
  height: 34px;
  flex: 0 0 auto;
  place-items: center;
  color: var(--ui-primary);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  border: var(--dv-border-width) solid currentColor;
  border-radius: 50%;
}

.section-heading h2 {
  margin: 2px 0 var(--dv-space-2);
  font-size: var(--dv-text-lg);
}

.section-heading p {
  margin: 0;
  color: var(--ui-text-muted);
  font-size: var(--dv-text-xs);
  line-height: var(--dv-leading-normal);
}

footer {
  display: flex;
  gap: var(--dv-space-5);
  align-items: center;
  justify-content: space-between;
  padding-top: var(--dv-space-2);
}

footer > div {
  flex: 1;
}

@media (max-width: 760px) {
  .broadcast-about-form {
    width: min(100% - 28px, 1100px);
  }

  section {
    grid-template-columns: 1fr;
  }
}
</style>
