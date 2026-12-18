<script setup lang="ts">
import { useUnsavedChanges } from '@dosvit/admin-forms/unsaved-changes'
import {
  emptyPublicDiscussionDocument,
  type PublicDiscussionActAdminDetail,
  type PublicDiscussionReferenceWrite,
} from '@dosvit/contracts/public-discussions'
import type { TiptapManagedDocument } from '@dosvit/contracts/rich-text'
import RichTextEditor from '@dosvit/rich-text/vue'
import { useAsyncData, useHead, useRoute, useRouter } from 'nuxt/app'
import { computed, ref, watch } from 'vue'
import {
  formatDiscussionDate,
  fromDateTimeLocal,
  lifecycleLabels,
  toDateTimeLocal,
} from '../../public-discussions-view'
import { usePublicDiscussionsClient } from '../../use-public-discussions-client'
import PublicDiscussionsAdminNav from '../components/PublicDiscussionsAdminNav.vue'

type EditableSection = {
  id?: string
  anchorKey: string
  title: string
  content: TiptapManagedDocument
  position: number
}

type ActDraft = {
  title: string
  intro: TiptapManagedDocument
  categoryId: string
  typeId: string
  tagIds: string[]
  authorKey: string
  initiatorKey: string
  opensAt: string
  closesAt: string
  sections: EditableSection[]
  relatedDocumentIds: string[]
}

const route = useRoute()
const router = useRouter()
const client = usePublicDiscussionsClient()
const id = typeof route.params.id === 'string' ? route.params.id : null
const isNew = id === null

const future = (days: number): string => {
  const date = new Date()
  date.setDate(date.getDate() + days)
  date.setMinutes(0, 0, 0)
  return toDateTimeLocal(date.toISOString())
}

const createDraft = (): ActDraft => ({
  title: '',
  intro: structuredClone(emptyPublicDiscussionDocument),
  categoryId: '',
  typeId: '',
  tagIds: [],
  authorKey: '',
  initiatorKey: '',
  opensAt: future(1),
  closesAt: future(15),
  sections: [
    {
      anchorKey: 'main-proposal',
      title: 'Основна пропозиція',
      content: structuredClone(emptyPublicDiscussionDocument),
      position: 0,
    },
  ],
  relatedDocumentIds: [],
})

const draft = ref<ActDraft>(createDraft())
const savedAct = ref<PublicDiscussionActAdminDetail | null>(null)
const saving = ref(false)
const actionKey = ref('')
const saveError = ref('')
const savedMessage = ref('')
const { markSaved } = useUnsavedChanges(draft)
markSaved()

const { data, error } = await useAsyncData(
  `public-discussions-admin-act-${id ?? 'new'}`,
  async () => {
    const [references, act] = await Promise.all([
      client.admin.references({}),
      id ? client.admin.acts.get({ id }) : Promise.resolve(null),
    ])
    return { references, act }
  },
)

const encodeReference = (
  reference: PublicDiscussionActAdminDetail['author'],
): string =>
  reference.kind === 'community-structure-unit'
    ? `unit:${reference.unit.id}`
    : `enterprise:${reference.enterprise.id}`

watch(
  data,
  (value) => {
    if (!value?.act) return
    const act = value.act
    savedAct.value = act
    draft.value = {
      title: act.title,
      intro: structuredClone(act.intro),
      categoryId: act.category.id,
      typeId: act.type.id,
      tagIds: act.tags.map((tag) => tag.id),
      authorKey: encodeReference(act.author),
      initiatorKey: encodeReference(act.initiator),
      opensAt: toDateTimeLocal(act.opensAt),
      closesAt: toDateTimeLocal(act.closesAt),
      sections: act.sections.map((section) => ({
        id: section.id,
        anchorKey: section.anchorKey,
        title: section.title ?? '',
        content: structuredClone(section.content),
        position: section.position,
      })),
      relatedDocumentIds: act.relatedDocuments.map((document) => document.id),
    }
    markSaved()
  },
  { immediate: true },
)

const referenceOptions = computed(() => [
  ...(data.value?.references.communityStructureUnits ?? []).map((unit) => ({
    value: `unit:${unit.id}`,
    label: `${unit.label}${unit.position ? ` · ${unit.position}` : ''}`,
  })),
  ...(data.value?.references.enterprises ?? []).map((enterprise) => ({
    value: `enterprise:${enterprise.id}`,
    label: enterprise.title,
  })),
])

function decodeReference(value: string): PublicDiscussionReferenceWrite {
  const [prefix, referenceId] = value.split(':')
  if (!referenceId) throw new Error('Reference is required.')
  return prefix === 'unit'
    ? { kind: 'community-structure-unit', id: referenceId }
    : { kind: 'enterprise', id: referenceId }
}

function addSection(): void {
  const next = draft.value.sections.length + 1
  draft.value.sections.push({
    anchorKey: `section-${next}`,
    title: '',
    content: structuredClone(emptyPublicDiscussionDocument),
    position: draft.value.sections.length,
  })
}

function removeSection(index: number): void {
  if (draft.value.sections.length <= 1) return
  draft.value.sections.splice(index, 1)
  draft.value.sections.forEach((section, position) => {
    section.position = position
  })
}

const writeInput = () => ({
  title: draft.value.title.trim(),
  intro: draft.value.intro,
  categoryId: draft.value.categoryId,
  typeId: draft.value.typeId,
  tagIds: draft.value.tagIds,
  author: decodeReference(draft.value.authorKey),
  initiator: decodeReference(draft.value.initiatorKey),
  opensAt: fromDateTimeLocal(draft.value.opensAt),
  closesAt: fromDateTimeLocal(draft.value.closesAt),
  sections: draft.value.sections.map((section, position) => ({
    ...(section.id ? { id: section.id } : {}),
    anchorKey: section.anchorKey.trim().toLowerCase(),
    title: section.title.trim() || null,
    content: section.content,
    position,
  })),
  relatedDocumentIds: draft.value.relatedDocumentIds,
})

async function save(): Promise<void> {
  saving.value = true
  saveError.value = ''
  savedMessage.value = ''
  try {
    const next = savedAct.value
      ? await client.admin.acts.update({
          id: savedAct.value.id,
          expectedRevision: savedAct.value.revision,
          ...writeInput(),
        })
      : await client.admin.acts.create(writeInput())
    savedAct.value = next
    for (const section of draft.value.sections) {
      const persisted = next.sections.find(
        (candidate) => candidate.anchorKey === section.anchorKey,
      )
      if (persisted) section.id = persisted.id
    }
    markSaved()
    savedMessage.value = 'Зміни збережено.'
    if (isNew) await router.replace(`/public-discussions/acts/${next.id}`)
  } catch {
    saveError.value =
      'Матеріал не збережено. Перевірте обов’язкові поля, унікальні якорі, дати та актуальність версії.'
  } finally {
    saving.value = false
  }
}

async function lifecycleAction(
  action: 'schedule' | 'close' | 'archive' | 'visibility',
): Promise<void> {
  if (!savedAct.value) return
  const act = savedAct.value
  actionKey.value = action
  saveError.value = ''
  try {
    if (action === 'schedule') {
      savedAct.value = await client.admin.acts.schedule({
        id: act.id,
        expectedRevision: act.revision,
      })
    } else if (action === 'close') {
      const reason = globalThis.prompt('Причина завершення (необов’язково):')
      if (reason === null) return
      savedAct.value = await client.admin.acts.close({
        id: act.id,
        expectedRevision: act.revision,
        reason: reason.trim() || null,
      })
    } else if (action === 'archive') {
      if (!globalThis.confirm('Архівувати цей матеріал?')) return
      savedAct.value = await client.admin.acts.archive({
        id: act.id,
        expectedRevision: act.revision,
      })
    } else {
      savedAct.value = await client.admin.acts.visibility({
        id: act.id,
        expectedRevision: act.revision,
        visibility: act.visibility === 'public' ? 'hidden' : 'public',
      })
    }
    savedMessage.value = 'Стан матеріалу оновлено.'
  } catch {
    saveError.value =
      'Стан не змінено. Перевірте дозволений перехід і актуальність версії.'
  } finally {
    actionKey.value = ''
  }
}

useHead(() => ({
  title: savedAct.value
    ? `${savedAct.value.title} · Редагування`
    : 'Нове обговорення',
}))
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy act-editor">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">Матеріали / {{ isNew ? 'створення' : 'редагування' }}</p>
        <h1 class="dv-page-header__title">{{ isNew ? 'Нове обговорення' : (savedAct?.title ?? 'Обговорення') }}</h1>
      </div>
      <NuxtLink to="/public-discussions">
        <UIcon name="i-lucide-arrow-left" aria-hidden="true" />
        До матеріалів
      </NuxtLink>
    </header>
    <PublicDiscussionsAdminNav />

    <p v-if="error" class="dv-notice" role="alert">
      Дані редактора не завантажено. Перевірте права доступу.
    </p>

    <template v-else-if="data">
      <section v-if="savedAct" class="dv-inverse act-editor__statusbar">
        <div>
          <span>Поточний стан</span>
          <strong>{{ lifecycleLabels[savedAct.lifecycle] }} · {{ savedAct.visibility === 'public' ? 'публічний' : 'прихований' }}</strong>
          <small>Оновлено {{ formatDiscussionDate(savedAct.updatedAt) }}</small>
        </div>
        <div>
          <button v-if="savedAct.lifecycle === 'draft'" type="button" :disabled="!!actionKey" @click="lifecycleAction('schedule')">Запланувати</button>
          <button v-if="savedAct.lifecycle === 'scheduled' || savedAct.lifecycle === 'open'" type="button" :disabled="!!actionKey" @click="lifecycleAction('close')">Завершити</button>
          <button v-if="savedAct.lifecycle !== 'archived'" type="button" :disabled="!!actionKey" @click="lifecycleAction('visibility')">
            {{ savedAct.visibility === 'public' ? 'Приховати' : 'Опублікувати' }}
          </button>
          <button v-if="savedAct.lifecycle !== 'archived'" class="danger" type="button" :disabled="!!actionKey" @click="lifecycleAction('archive')">Архівувати</button>
        </div>
      </section>

      <form class="dv-form act-editor__form" @submit.prevent="save">
        <section>
          <header><span>01</span><div><h2>Основне</h2><p>Назва, класифікація та відповідальні сторони.</p></div></header>
          <label class="wide"><span>Назва *</span><input v-model="draft.title" required maxlength="200" /></label>
          <label><span>Категорія *</span><select v-model="draft.categoryId" required><option value="" disabled>Оберіть</option><option v-for="item in data.references.categories.filter((value) => value.isActive || value.id === draft.categoryId)" :key="item.id" :value="item.id">{{ item.name }}</option></select></label>
          <label><span>Тип *</span><select v-model="draft.typeId" required><option value="" disabled>Оберіть</option><option v-for="item in data.references.types.filter((value) => value.isActive || value.id === draft.typeId)" :key="item.id" :value="item.id">{{ item.name }}</option></select></label>
          <label><span>Автор *</span><select v-model="draft.authorKey" required><option value="" disabled>Оберіть</option><option v-for="item in referenceOptions" :key="item.value" :value="item.value">{{ item.label }}</option></select></label>
          <label><span>Ініціатор *</span><select v-model="draft.initiatorKey" required><option value="" disabled>Оберіть</option><option v-for="item in referenceOptions" :key="item.value" :value="item.value">{{ item.label }}</option></select></label>
          <label class="wide"><span>Теги</span><select v-model="draft.tagIds" multiple size="4"><option v-for="item in data.references.tags.filter((value) => value.isActive || draft.tagIds.includes(value.id))" :key="item.id" :value="item.id">{{ item.name }}</option></select></label>
        </section>

        <section>
          <header><span>02</span><div><h2>Період участі</h2><p>Матеріал відкриється й закриється автоматично за цим графіком.</p></div></header>
          <label><span>Відкривається *</span><input v-model="draft.opensAt" required type="datetime-local" /></label>
          <label><span>Закривається *</span><input v-model="draft.closesAt" required type="datetime-local" /></label>
        </section>

        <section>
          <header><span>03</span><div><h2>Вступ</h2><p>Коротко поясніть проблему й очікуваний результат.</p></div></header>
          <div class="wide">
            <RichTextEditor
              v-model="draft.intro"
              managed-images
              :upload-image="client.uploadObject"
            />
          </div>
        </section>

        <section>
          <header>
            <span>04</span>
            <div><h2>Розділи пропозиції</h2><p>Кожен розділ має окрему гілку реакцій і коментарів.</p></div>
            <button type="button" @click="addSection">
              <UIcon name="i-lucide-plus" aria-hidden="true" />
              Додати розділ
            </button>
          </header>
          <article v-for="(section, index) in draft.sections" :key="section.id ?? index" class="act-editor__section">
            <header><strong>Розділ {{ index + 1 }}</strong><button type="button" :disabled="draft.sections.length <= 1" @click="removeSection(index)">Видалити</button></header>
            <label><span>Заголовок</span><input v-model="section.title" maxlength="300" /></label>
            <label><span>Якір *</span><input v-model="section.anchorKey" required maxlength="100" pattern="[a-z0-9]+(?:-[a-z0-9]+)*" /></label>
            <div class="wide">
              <RichTextEditor
                v-model="section.content"
                managed-images
                :upload-image="client.uploadObject"
              />
            </div>
          </article>
        </section>

        <section>
          <header><span>05</span><div><h2>Пов’язані документи</h2><p>Оберіть уже опубліковані документи громади.</p></div></header>
          <label class="wide"><span>Документи</span><select v-model="draft.relatedDocumentIds" multiple size="7"><option v-for="document in data.references.documents" :key="document.id" :value="document.id">{{ document.number ? `${document.number} · ` : '' }}{{ document.title }}</option></select></label>
        </section>

        <footer>
          <div>
            <p v-if="saveError" class="dv-notice" role="alert">{{ saveError }}</p>
            <p v-if="savedMessage" class="dv-notice is-success" role="status">{{ savedMessage }}</p>
          </div>
          <NuxtLink to="/public-discussions">Скасувати</NuxtLink>
          <button type="submit" :disabled="saving">{{ saving ? 'Зберігаємо…' : 'Зберегти матеріал' }}</button>
        </footer>
      </form>
    </template>
  </main>
</template>

<style scoped>

.act-editor > header,
.act-editor__statusbar,
.act-editor__form > footer,
.act-editor__form section > header,
.act-editor__section > header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--dv-space-4);
}

.act-editor > header p {
  margin: 0;
  color: var(--dv-text);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.act-editor h1 {
  margin: var(--dv-space-1) 0 0;
  color: var(--dv-text);
  font-size: var(--dv-title-page);
  line-height: var(--dv-leading-tight);
}

.act-editor a {
  color: var(--dv-text);
  font-weight: var(--dv-weight-bold);
  text-decoration: none;
}

/*
 * The dark panel, its corner and its ink all come from `.dv-inverse`. Painting
 * `--dv-surface-inverse` by hand left every token inside calibrated for paper:
 * the link ink landed on the dark bar at 2.83:1.
 */
.act-editor__statusbar {
  padding: var(--dv-space-4) var(--dv-space-5);
}

.act-editor__statusbar > div:first-child {
  display: grid;
  gap: var(--dv-space-1);
}

/*
 * `--dv-link`, not `--dv-info`: the info colour is a fill as much as an ink and
 * is calibrated against paper, so on this dark bar it measured 2.83:1.
 * `.dv-inverse` restates `--dv-link` for whichever way the panel is facing.
 */
.act-editor__statusbar span,
.act-editor__statusbar small {
  color: var(--dv-link);
  font-size: var(--dv-text-xs);
}

.act-editor__statusbar > div:last-child {
  display: flex;
  flex-wrap: wrap;
  gap: var(--dv-space-2);
}

.act-editor button {
  padding: var(--dv-space-2) var(--dv-space-3);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: 0.55rem;
  color: var(--dv-text);
  background: var(--dv-surface);
  font: inherit;
  font-size: var(--dv-text-sm);
  font-weight: var(--dv-weight-bold);
  cursor: pointer;
}

.act-editor button.danger {
  border-color: var(--dv-border);
  color: var(--dv-text);
}

/*
 * The status bar is a dark panel: `.dv-inverse` turns the page's button ink
 * light, so the button has to drop the paper fill or its label vanishes.
 */
.act-editor .act-editor__statusbar button {
  border-color: var(--dv-text-inverse-muted);
  color: var(--dv-text-inverse);
  background: transparent;
}

.act-editor button:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.act-editor__form {
  display: grid;
  gap: var(--dv-space-4);
}

.act-editor__form > section {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--dv-space-4);
  padding: clamp(1.25rem, 4vw, 2.2rem);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: 1rem;
  background: var(--dv-surface);
}

.act-editor__form section > header {
  grid-column: 1 / -1;
  align-items: flex-start;
  justify-content: flex-start;
}

.act-editor__form section > header > span {
  color: var(--dv-text);
  font-weight: var(--dv-weight-bold);
}

.act-editor__form section > header > button {
  margin-left: auto;
}

.act-editor h2,
.act-editor__form section header p {
  margin: 0;
}

.act-editor h2 {
  color: var(--dv-text);
}

.act-editor__form section header p {
  margin-top: var(--dv-space-1);
  color: var(--dv-text-muted);
  font-size: var(--dv-text-sm);
}

.act-editor__form label {
  display: grid;
  gap: var(--dv-space-1);
}

.act-editor__form label > span {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
}

.act-editor__form input,
.act-editor__form select {
  min-height: 2.7rem;
  min-width: 0;
  padding: var(--dv-space-3) var(--dv-space-3);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: 0.55rem;
  background: var(--dv-surface);
  font: inherit;
}

.act-editor__form select[multiple] {
  min-height: 8rem;
}

.act-editor__form .wide,
.act-editor__section {
  grid-column: 1 / -1;
}

.act-editor__section {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--dv-space-3);
  padding: var(--dv-space-4);
  border-radius: 0.75rem;
  background: var(--dv-info-soft);
}

.act-editor__section > header {
  grid-column: 1 / -1;
}

.act-editor__form > footer {
  position: sticky;
  bottom: 0;
  padding: var(--dv-space-4);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: 0.8rem;
  background: var(--dv-surface);
  box-shadow: var(--dv-shadow-lg);
}

.act-editor__form > footer > div {
  flex: 1;
}

.act-editor__form > footer > button {
  border-color: var(--dv-text);
  color: var(--dv-text-inverse);
  background: var(--dv-surface-inverse);
}





@media (max-width: 48rem) {
  .act-editor > header,
  .act-editor__statusbar,
  .act-editor__form > footer {
    align-items: flex-start;
    flex-direction: column;
  }

  .act-editor__form > section,
  .act-editor__section {
    grid-template-columns: 1fr;
  }
}
</style>
