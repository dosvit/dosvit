<script setup lang="ts">
import {
  type BroadcastAdminVideo,
  type BroadcastVideoKind,
  broadcastCoverMediaTypeSchema,
  broadcastVideoCreateSchema,
} from '@dosvit/contracts/broadcasts'
import { createError, navigateTo, useAsyncData, useRoute } from 'nuxt/app'
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'

import { broadcastsFeatureDefinition } from '../../../definition'
import { useBroadcastsClient } from '../../use-broadcasts-client'

const route = useRoute()
const client = useBroadcastsClient()
const broadcastId =
  typeof route.params.broadcastId === 'string' ? route.params.broadcastId : null
const isCreating = broadcastId === null
if (
  isCreating &&
  route.params.videoKind !== 'board_meeting' &&
  route.params.videoKind !== 'surveillance'
) {
  throw createError({
    statusCode: 404,
    message: 'Невідомий вид трансляції',
  })
}
const requestedKind: BroadcastVideoKind =
  route.params.videoKind === 'surveillance' ? 'surveillance' : 'board_meeting'

const { data: initialData, error: loadError } = await useAsyncData(
  `broadcasts-admin-form:${broadcastId ?? requestedKind}`,
  async () => {
    const [references, video] = await Promise.all([
      client.admin.references({}),
      broadcastId
        ? client.admin.get({ id: broadcastId })
        : Promise.resolve(null),
    ])
    return { references, video }
  },
)

const initialVideo = initialData.value?.video
const kind = initialVideo?.kind ?? requestedKind

function toLocalDateTime(value: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'Europe/Kyiv',
  })
    .formatToParts(new Date(value))
    .reduce<Record<string, string>>((result, part) => {
      result[part.type] = part.value
      return result
    }, {})
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`
}

function kyivOffsetAt(timestamp: number): number {
  const parts = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
    timeZone: 'Europe/Kyiv',
  })
    .formatToParts(new Date(timestamp))
    .reduce<Record<string, string>>((result, part) => {
      result[part.type] = part.value
      return result
    }, {})
  const representedAsUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
  )
  return representedAsUtc - timestamp
}

function fromKyivLocalDateTime(value: string): string | null {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/u)
  if (!match) {
    return null
  }
  const [, year, month, day, hour, minute] = match
  const localAsUtc = Date.UTC(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
  )
  const firstCandidate = localAsUtc - kyivOffsetAt(localAsUtc)
  const candidate = localAsUtc - kyivOffsetAt(firstCandidate)
  const iso = new Date(candidate).toISOString()
  return toLocalDateTime(iso) === value ? iso : null
}

const draft = reactive({
  title: initialVideo?.title ?? '',
  description: initialVideo?.description ?? '',
  durationLabel: initialVideo?.durationLabel ?? '',
  youtubeSource: initialVideo?.youtubeVideoId ?? '',
  eventAtLocal: initialVideo
    ? toLocalDateTime(initialVideo.eventAt)
    : toLocalDateTime(new Date().toISOString()),
  sessionId: initialVideo?.session?.id ?? 'none',
  convocationId: initialVideo?.convocation?.id ?? 'none',
  coverObjectId: initialVideo?.cover?.id ?? null,
})
const savedSnapshot = ref(JSON.stringify(draft))
const validationMessages = ref<string[]>([])
const saveError = ref('')
const saving = ref(false)
const uploading = ref(false)
const coverName = ref(initialVideo?.cover?.originalName ?? '')
const localCoverPreviewUrl = ref<string | null>(null)
const canEdit = computed(() => isCreating || initialVideo?.state !== 'archived')
const coverPreviewUrl = computed(
  () =>
    localCoverPreviewUrl.value ??
    (initialVideo?.cover && draft.coverObjectId === initialVideo.cover.id
      ? initialVideo.cover.imageUrl
      : null),
)
const hasChanges = computed(
  () => canEdit.value && JSON.stringify(draft) !== savedSnapshot.value,
)
const sessionOptions = computed(() => [
  { label: 'Без сесії', value: 'none' },
  ...(initialData.value?.references.sessions ?? []).map((session) => ({
    label: session.convocation
      ? `${session.title} · ${session.convocation.title}`
      : session.title,
    value: session.id,
  })),
])
const convocationOptions = computed(() => [
  { label: 'Без скликання', value: 'none' },
  ...(initialData.value?.references.convocations ?? []).map((convocation) => ({
    label: convocation.title,
    value: convocation.id,
  })),
])

function setSession(sessionId: string): void {
  draft.sessionId = sessionId
  if (sessionId === 'none') {
    return
  }
  const session = initialData.value?.references.sessions.find(
    (item) => item.id === sessionId,
  )
  if (session?.convocation) {
    draft.convocationId = session.convocation.id
  }
}

function releaseLocalCoverPreview(): void {
  if (!localCoverPreviewUrl.value) {
    return
  }
  URL.revokeObjectURL(localCoverPreviewUrl.value)
  localCoverPreviewUrl.value = null
}

async function uploadCover(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0] ?? null
  input.value = ''
  if (!file) {
    return
  }
  if (!broadcastCoverMediaTypeSchema.safeParse(file.type).success) {
    saveError.value =
      'Обкладинка має бути зображенням AVIF, GIF, JPEG, PNG або WebP.'
    return
  }

  uploading.value = true
  saveError.value = ''
  try {
    const object = await client.uploadObject(file)
    if (!broadcastCoverMediaTypeSchema.safeParse(object.mediaType).success) {
      saveError.value = 'Сховище не прийняло обкладинку як зображення.'
      return
    }
    releaseLocalCoverPreview()
    localCoverPreviewUrl.value = URL.createObjectURL(file)
    draft.coverObjectId = object.id
    coverName.value = object.originalName
  } catch {
    saveError.value = 'Не вдалося завантажити обкладинку.'
  } finally {
    uploading.value = false
  }
}

function removeCover(): void {
  releaseLocalCoverPreview()
  draft.coverObjectId = null
  coverName.value = ''
}

async function save(): Promise<void> {
  validationMessages.value = []
  saveError.value = ''
  if (!isCreating && !initialVideo) {
    saveError.value = 'Трансляцію для редагування не знайдено.'
    return
  }
  const eventAt = fromKyivLocalDateTime(draft.eventAtLocal)
  if (!eventAt) {
    validationMessages.value = ['Вкажіть коректні дату й час події.']
    return
  }
  const parsed = broadcastVideoCreateSchema.safeParse({
    kind,
    title: draft.title,
    description: draft.description.trim() || null,
    durationLabel: draft.durationLabel.trim() || null,
    youtubeSource: draft.youtubeSource,
    eventAt,
    sessionId:
      kind === 'board_meeting' && draft.sessionId !== 'none'
        ? draft.sessionId
        : null,
    convocationId:
      kind === 'board_meeting' && draft.convocationId !== 'none'
        ? draft.convocationId
        : null,
    coverObjectId: draft.coverObjectId,
  })
  if (!parsed.success) {
    validationMessages.value = parsed.error.issues.map((issue) => issue.message)
    return
  }

  saving.value = true
  try {
    let video: BroadcastAdminVideo
    if (isCreating) {
      video = await client.admin.create(parsed.data)
    } else {
      if (!initialVideo || !broadcastId) {
        saveError.value = 'Трансляцію для редагування не знайдено.'
        return
      }
      video = await client.admin.update({
        id: broadcastId,
        expectedUpdatedAt: initialVideo.updatedAt,
        ...parsed.data,
      })
    }
    Object.assign(draft, {
      title: video.title,
      description: video.description ?? '',
      durationLabel: video.durationLabel ?? '',
      youtubeSource: video.youtubeVideoId,
      eventAtLocal: toLocalDateTime(video.eventAt),
      sessionId: video.session?.id ?? 'none',
      convocationId: video.convocation?.id ?? 'none',
      coverObjectId: video.cover?.id ?? null,
    })
    savedSnapshot.value = JSON.stringify(draft)
    await navigateTo('/broadcasts')
  } catch {
    saveError.value =
      'Не вдалося зберегти трансляцію. Перевірте YouTube-адресу, довідники, права та поточний стан.'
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
onBeforeUnmount(() => {
  globalThis.removeEventListener('beforeunload', beforeUnload)
  releaseLocalCoverPreview()
})
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy broadcast-form">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">{{ broadcastsFeatureDefinition.label }}</p>
        <h1 class="dv-page-header__title">
          {{
            isCreating
              ? kind === 'board_meeting'
                ? 'Нове засідання'
                : 'Нова камера'
              : 'Трансляція'
          }}
        </h1>
        <span class="dv-page-header__lead">
          {{
            kind === 'board_meeting'
              ? 'Запис засідання ради з перевіреними довідниками Документів.'
              : 'Оглядова трансляція без сесії та скликання.'
          }}
        </span>
      </div>
      <UButton to="/broadcasts" color="neutral" variant="ghost" leading-icon="i-lucide-arrow-left">
        До списку
      </UButton>
    </header>

    <UAlert
      v-if="loadError || !initialData"
      color="error"
      variant="subtle"
      title="Форму не завантажено"
      description="Не вдалося отримати трансляцію або довідники."
    />

    <form v-else class="broadcast-form__body" @submit.prevent="save">
      <UAlert
        v-if="!canEdit"
        color="warning"
        variant="subtle"
        title="Архівний запис доступний лише для перегляду"
        description="Спочатку відновіть його зі списку трансляцій."
      />

      <section>
        <div class="section-heading">
          <span>01</span>
          <div>
            <h2>Основні відомості</h2>
            <p>Розділ фіксується під час створення і надалі не змінюється.</p>
          </div>
        </div>
        <div class="section-fields">
          <UFormField label="Розділ">
            <UInput
              :model-value="
                kind === 'board_meeting'
                  ? 'Засідання ради'
                  : 'Оглядові камери'
              "
              disabled
            />
          </UFormField>
          <UFormField label="Заголовок" required>
            <UInput
              v-model="draft.title"
              maxlength="100"
              :disabled="!canEdit"
            />
          </UFormField>
          <UFormField label="Опис">
            <UTextarea
              v-model="draft.description"
              maxlength="300"
              :rows="4"
              :disabled="!canEdit"
            />
          </UFormField>
          <UFormField label="Тривалість" hint="Наприклад, 48 хв">
            <UInput
              v-model="draft.durationLabel"
              maxlength="50"
              :disabled="!canEdit"
            />
          </UFormField>
        </div>
      </section>

      <section>
        <div class="section-heading">
          <span>02</span>
          <div>
            <h2>Обкладинка</h2>
            <p>
              Горизонтальне зображення представляє трансляцію у переліку,
              деталях і посиланнях для поширення.
            </p>
          </div>
        </div>
        <div class="cover-editor">
          <figure :class="{ 'cover-editor__preview--empty': !coverPreviewUrl }">
            <img
              v-if="coverPreviewUrl"
              :src="coverPreviewUrl"
              :alt="`Попередній перегляд обкладинки: ${draft.title || 'нова трансляція'}`"
            />
            <span v-else>Обкладинку не вибрано</span>
          </figure>
          <div class="cover-editor__controls">
            <strong v-if="coverName">{{ coverName }}</strong>
            <span v-else>AVIF, GIF, JPEG, PNG або WebP · до 10 МБ</span>
            <div v-if="canEdit">
              <label class="cover-file-control">
                <span>
                  {{
                    uploading
                      ? 'Завантаження…'
                      : draft.coverObjectId
                        ? 'Замінити обкладинку'
                        : 'Вибрати обкладинку'
                  }}
                </span>
                <input
                  type="file"
                  accept="image/avif,image/gif,image/jpeg,image/png,image/webp"
                  :disabled="uploading"
                  @change="uploadCover"
                />
              </label>
              <UButton
                v-if="draft.coverObjectId"
                type="button"
                color="neutral"
                variant="ghost"
                :disabled="uploading"
                @click="removeCover"
              >
                Прибрати
              </UButton>
            </div>
          </div>
        </div>
      </section>

      <section>
        <div class="section-heading">
          <span>03</span>
          <div>
            <h2>Відео і дата події</h2>
            <p>
              Можна вставити 11-символьний YouTube ID або підтримувану
              YouTube-адресу. Зберігається лише ID.
            </p>
          </div>
        </div>
        <div class="section-fields">
          <UFormField label="YouTube URL або ID" required>
            <UInput
              v-model="draft.youtubeSource"
              maxlength="2048"
              placeholder="https://youtu.be/…"
              :disabled="!canEdit"
            />
          </UFormField>
          <UFormField
            :label="
              kind === 'board_meeting'
                ? 'Дата й час засідання'
                : 'Дата й час трансляції'
            "
            required
          >
            <UInput
              v-model="draft.eventAtLocal"
              type="datetime-local"
              :disabled="!canEdit"
            />
          </UFormField>
        </div>
      </section>

      <section v-if="kind === 'board_meeting'">
        <div class="section-heading">
          <span>04</span>
          <div>
            <h2>Сесія та скликання</h2>
            <p>
              Значення посилаються на стабільні довідники модуля Документів.
            </p>
          </div>
        </div>
        <div class="section-fields section-fields--pair">
          <UFormField label="Сесія">
            <USelect
              :model-value="draft.sessionId"
              :items="sessionOptions"
              value-key="value"
              :disabled="!canEdit"
              @update:model-value="setSession"
            />
          </UFormField>
          <UFormField label="Скликання">
            <USelect
              v-model="draft.convocationId"
              :items="convocationOptions"
              value-key="value"
              :disabled="!canEdit"
            />
          </UFormField>
        </div>
      </section>

      <footer>
        <div aria-live="polite">
          <UAlert
            v-if="validationMessages.length > 0"
            color="warning"
            variant="subtle"
            title="Перевірте поля"
            :description="validationMessages.join(' ')"
          />
          <UAlert
            v-else-if="saveError"
            color="error"
            variant="subtle"
            title="Не збережено"
            :description="saveError"
          />
          <p v-else-if="initialVideo">
            Стан:
            <strong>
              {{
                initialVideo.state === 'published'
                  ? 'опубліковано'
                  : initialVideo.state === 'archived'
                    ? 'архів'
                    : 'чернетка'
              }}
            </strong>
          </p>
        </div>
        <UButton
          v-if="canEdit"
          type="submit"
          size="lg"
          :loading="saving"
          :disabled="!hasChanges && !isCreating"
        >
          Зберегти
        </UButton>
      </footer>
    </form>
  </main>
</template>

<style scoped>
.broadcast-form__body {
  display: grid;
  gap: var(--dv-space-5);
}

.broadcast-form__body > section {
  display: grid;
  grid-template-columns: minmax(210px, 0.42fr) minmax(0, 1fr);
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

.section-fields {
  display: grid;
  gap: var(--dv-space-4);
}

.section-fields--pair {
  grid-template-columns: 1fr 1fr;
}

.cover-editor {
  display: grid;
  gap: var(--dv-space-4);
}

.cover-editor figure {
  display: grid;
  overflow: hidden;
  aspect-ratio: 16 / 9;
  margin: 0;
  place-items: center;
  background: color-mix(in srgb, var(--ui-primary) 8%, var(--ui-bg));
  border: var(--dv-border-width) solid var(--ui-border);
  border-radius: calc(var(--ui-radius) * 0.7);
}

.cover-editor figure img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.cover-editor__controls > span {
  color: var(--ui-text-muted);
  font-size: var(--dv-text-xs);
}

/* The placeholder sits on an accent tint, where muted ink reaches only
   4.4:1; the subtle step clears it. */
.cover-editor figure span {
  color: var(--dv-text-subtle);
  font-size: var(--dv-text-xs);
}

.cover-editor__controls,
.cover-editor__controls > div {
  display: flex;
  gap: var(--dv-space-3);
  align-items: center;
  justify-content: space-between;
}

.cover-editor__controls strong {
  overflow-wrap: anywhere;
}

.cover-file-control {
  display: inline-flex;
  min-height: 38px;
  align-items: center;
  padding: 0 var(--dv-space-3);
  color: var(--ui-primary);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  cursor: pointer;
  border: var(--dv-border-width) solid currentColor;
  border-radius: var(--ui-radius);
}

.cover-file-control:focus-within {
  outline: 3px solid color-mix(in srgb, var(--ui-primary) 32%, transparent);
  outline-offset: 2px;
}

.cover-file-control input {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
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

footer p {
  margin: 0;
  color: var(--ui-text-muted);
  font-size: var(--dv-text-xs);
}

@media (max-width: 760px) {
  .broadcast-form {
    width: min(100% - 28px, 1040px);
  }

  .broadcast-form__body > section {
    grid-template-columns: 1fr;
  }

  .section-fields--pair {
    grid-template-columns: 1fr;
  }

  .cover-editor__controls,
  .cover-editor__controls > div {
    align-items: stretch;
    flex-direction: column;
  }
}
</style>
