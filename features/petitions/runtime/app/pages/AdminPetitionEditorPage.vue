<script setup lang="ts">
import { useUnsavedChanges } from '@dosvit/admin-forms/unsaved-changes'
import {
  emptyPetitionDocument,
  type PetitionAdminDetail,
  type PetitionCreateMine,
  type PetitionResponsibleWrite,
  petitionAnswerInputSchema,
  petitionCreateForMemberSchema,
  petitionUpdateContentSchema,
} from '@dosvit/contracts/petitions'
import RichTextEditor from '@dosvit/rich-text/vue'
import { navigateTo, useAsyncData, useRoute } from 'nuxt/app'
import { computed, ref } from 'vue'
import {
  appendPetitionFile,
  createEmptyPetition,
  petitionDetailToContent,
} from '../../petitions-form'
import {
  formatPetitionDateTime,
  petitionFileSize,
  petitionLifecycleLabels,
  petitionResponsibleLabel,
} from '../../petitions-view'
import { usePetitionsClient } from '../../use-petitions-client'
import PetitionProgress from '../components/PetitionProgress.vue'
import PetitionRichText from '../components/PetitionRichText.vue'
import PetitionsAdminNav from '../components/PetitionsAdminNav.vue'

const route = useRoute()
const client = usePetitionsClient()
const petitionId =
  typeof route.params.petitionId === 'string' ? route.params.petitionId : null
const isCreating = petitionId === null

const { data: initial, error: loadError } = await useAsyncData(
  `petitions-admin-editor:${petitionId ?? 'new'}`,
  async () => {
    const [references, petition] = await Promise.all([
      client.admin.references({}),
      petitionId ? client.admin.get({ id: petitionId }) : Promise.resolve(null),
    ])
    return { references, petition }
  },
)

const initialPetition = initial.value?.petition ?? null
const current = ref<PetitionAdminDetail | null>(initialPetition)
const draft = ref<PetitionCreateMine>(
  initialPetition
    ? petitionDetailToContent(initialPetition)
    : createEmptyPetition(
        initial.value?.references.categories.find((item) => item.isActive)?.id,
      ),
)
const memberProfileId = ref('')
const objectNames = ref<Record<string, string>>({})
const rejectReason = ref('')
const response = ref(structuredClone(emptyPetitionDocument))
const responsibleKind = ref<PetitionResponsibleWrite['kind']>(
  current.value?.responsible?.kind ?? 'community-structure-unit',
)
const responsibleId = ref(
  current.value?.responsible?.kind === 'community-structure-unit'
    ? (current.value.responsible.unit?.id ?? '')
    : (current.value?.responsible?.enterprise?.id ?? ''),
)
const responseAttachments = ref<
  Array<{ objectId: string; title: string | null; position: number }>
>([])
const validationMessages = ref<string[]>([])
const actionError = ref('')
const actionMessage = ref('')
const saving = ref(false)
const uploading = ref(false)

const activeCategories = computed(() =>
  (initial.value?.references.categories ?? []).filter(
    (item) => item.isActive || item.id === draft.value.categoryId,
  ),
)
const contentEditable = computed(
  () => isCreating || current.value?.lifecycle === 'pending-moderation',
)
const uploadCount = computed(
  () =>
    (draft.value.coverObjectId ? 1 : 0) +
    draft.value.gallery.length +
    draft.value.documents.length,
)
const responsibleOptions = computed(() =>
  responsibleKind.value === 'community-structure-unit'
    ? (initial.value?.references.communityStructureUnits ?? []).map((item) => ({
        label: item.label,
        value: item.id,
      }))
    : (initial.value?.references.enterprises ?? []).map((item) => ({
        label: item.title,
        value: item.id,
      })),
)
const { markSaved } = useUnsavedChanges(
  computed(() => {
    if (contentEditable.value) {
      return {
        kind: 'content',
        memberProfileId: memberProfileId.value,
        draft: draft.value,
      }
    }
    if (current.value?.lifecycle === 'awaiting-response') {
      return {
        kind: 'response',
        response: response.value,
        responsibleKind: responsibleKind.value,
        responsibleId: responsibleId.value,
        responseAttachments: responseAttachments.value,
      }
    }
    return { kind: 'readonly' }
  }),
)

const setCurrent = (petition: PetitionAdminDetail): void => {
  current.value = petition
  draft.value = petitionDetailToContent(petition)
  responsibleKind.value =
    petition.responsible?.kind ?? 'community-structure-unit'
  responsibleId.value =
    petition.responsible?.kind === 'community-structure-unit'
      ? (petition.responsible.unit?.id ?? '')
      : (petition.responsible?.enterprise?.id ?? '')
}

const upload = async (
  event: Event,
  role: 'cover' | 'gallery' | 'document' | 'response',
): Promise<void> => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  uploading.value = true
  actionError.value = ''
  try {
    const object = await client.uploadObject(file)
    objectNames.value = { ...objectNames.value, [object.id]: file.name }
    if (role === 'response') {
      responseAttachments.value.push({
        objectId: object.id,
        title: file.name.slice(0, 300),
        position: responseAttachments.value.length * 10,
      })
    } else {
      appendPetitionFile(
        draft.value,
        object.id,
        role,
        role === 'cover' ? null : file.name.slice(0, 300),
      )
    }
  } catch {
    actionError.value = 'Файл не завантажено. Перевірте формат і розмір.'
  } finally {
    uploading.value = false
  }
}

const save = async (): Promise<void> => {
  validationMessages.value = []
  actionError.value = ''
  actionMessage.value = ''
  saving.value = true
  try {
    if (isCreating) {
      const parsed = petitionCreateForMemberSchema.safeParse({
        memberProfileId: memberProfileId.value,
        ...draft.value,
      })
      if (!parsed.success) {
        validationMessages.value = parsed.error.issues.map(
          (issue) => `${issue.path.join('.') || 'форма'}: ${issue.message}`,
        )
        return
      }
      const created = await client.admin.createForMember(parsed.data)
      markSaved()
      await navigateTo(`/petitions/${created.id}`)
      return
    }
    if (!current.value) return
    const parsed = petitionUpdateContentSchema.safeParse({
      id: current.value.id,
      expectedRevision: current.value.revision,
      ...draft.value,
    })
    if (!parsed.success) {
      validationMessages.value = parsed.error.issues.map(
        (issue) => `${issue.path.join('.') || 'форма'}: ${issue.message}`,
      )
      return
    }
    setCurrent(await client.admin.updateContent(parsed.data))
    markSaved()
    actionMessage.value = 'Зміст петиції збережено.'
  } catch {
    actionError.value =
      'Запис не збережено. Перевірте автора, категорію, файли або оновіть після конфлікту.'
  } finally {
    saving.value = false
  }
}

const runLifecycle = async (
  operation: (petition: PetitionAdminDetail) => Promise<PetitionAdminDetail>,
  message: string,
): Promise<void> => {
  if (!current.value) return
  saving.value = true
  actionError.value = ''
  actionMessage.value = ''
  try {
    setCurrent(await operation(current.value))
    markSaved()
    actionMessage.value = message
  } catch {
    actionError.value =
      'Перехід не виконано. Перевірте стан, дедлайн, обов’язкові поля та редакцію запису.'
  } finally {
    saving.value = false
  }
}

const publish = (): Promise<void> =>
  runLifecycle(
    (petition) =>
      client.admin.publish({
        id: petition.id,
        expectedRevision: petition.revision,
      }),
    'Петицію оприлюднено, збір підписів розпочато.',
  )

const reject = (): Promise<void> =>
  runLifecycle(
    (petition) =>
      client.admin.reject({
        id: petition.id,
        expectedRevision: petition.revision,
        reason: rejectReason.value.trim(),
      }),
    'Петицію відхилено.',
  )

const complete = (): Promise<void> =>
  runLifecycle(
    (petition) =>
      client.admin.completeCollection({
        id: petition.id,
        expectedRevision: petition.revision,
      }),
    'Збір підписів завершено за серверним дедлайном.',
  )

const answer = async (): Promise<void> => {
  if (!current.value) return
  validationMessages.value = []
  const parsed = petitionAnswerInputSchema.safeParse({
    id: current.value.id,
    expectedRevision: current.value.revision,
    response: response.value,
    responsible: { kind: responsibleKind.value, id: responsibleId.value },
    responseAttachments: responseAttachments.value,
  })
  if (!parsed.success) {
    validationMessages.value = parsed.error.issues.map(
      (issue) => `${issue.path.join('.') || 'відповідь'}: ${issue.message}`,
    )
    return
  }
  await runLifecycle(
    () => client.admin.answer(parsed.data),
    'Офіційну відповідь оприлюднено.',
  )
}

const download = async (relationId: string): Promise<void> => {
  try {
    const result = await client.admin.download({ relationId })
    globalThis.open?.(result.url, '_blank', 'noopener,noreferrer')
  } catch {
    actionError.value = 'Файл не завантажено.'
  }
}

const printPage = (): void => globalThis.print()
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy petition-editor">
    <PetitionsAdminNav :petition-id="petitionId" />
    <header class="dv-page-header"><div class="dv-page-header__text"><p class="dv-page-header__eyebrow">{{ isCreating ? 'Новий запис' : `Петиція № ${current?.number ?? '—'}` }}</p><h1 class="dv-page-header__title">{{ isCreating ? 'Створити петицію' : current?.title }}</h1><span class="dv-page-header__lead" v-if="current">{{ petitionLifecycleLabels[current.lifecycle] }}</span><span v-else>Створення від імені визначеного мешканця громади.</span></div><div class="dv-page-header__aside"><div><UButton v-if="current" color="neutral" variant="outline" @click="printPage">Друк</UButton><UButton to="/petitions" color="neutral" variant="ghost">До черги</UButton></div></div></header>

    <UAlert v-if="loadError || actionError" color="error" title="Дію не виконано" :description="actionError || 'Запис не завантажено.'" />
    <UAlert v-if="actionMessage" color="success" title="Готово" :description="actionMessage" />
    <UAlert v-if="validationMessages.length" color="warning" title="Перевірте форму" :description="validationMessages.join(' · ')" />
    <div v-if="!isCreating && current" class="petition-editor__summary"><UCard><b>{{ current.author.displayName }}</b><span>Автор</span><small>{{ current.author.email ?? current.author.phone ?? 'Без контакту' }}</small></UCard><UCard><PetitionProgress :signed="current.signatureCount" :required="current.requiredSignatureCount" compact /></UCard><UCard><b>{{ petitionResponsibleLabel(current.responsible) }}</b><span>Відповідальний</span></UCard><UCard><b>{{ formatPetitionDateTime(current.signatureDeadlineAt) }}</b><span>Дедлайн збору</span></UCard></div>

    <UCard>
      <template #header><div class="petition-editor__card-title"><div><h2>Зміст петиції</h2><span>{{ contentEditable ? 'Поля та вкладення доступні для збереження.' : 'Зміст зафіксовано поточним станом.' }}</span></div><UButton v-if="contentEditable" :loading="saving" @click="save">{{ isCreating ? 'Створити' : 'Зберегти зміст' }}</UButton></div></template>
      <form class="petition-editor__content" @submit.prevent="save">
        <MemberPicker v-if="isCreating" v-model="memberProfileId" :disabled="!contentEditable" />
        <UFormField label="Категорія" required><USelect v-model="draft.categoryId" value-key="value" :disabled="!contentEditable" :items="activeCategories.map((item) => ({ label: item.label, value: item.id }))" /></UFormField>
        <UFormField label="Заголовок" required><UInput v-model="draft.title" maxlength="300" :disabled="!contentEditable" /></UFormField>
        <UFormField label="Текст" required><RichTextEditor v-model="draft.body" :disabled="!contentEditable" /></UFormField>
        <div v-if="contentEditable" class="petition-editor__uploads"><label><span>Обкладинка</span><input type="file" accept="image/jpeg,image/png" :disabled="uploading || (uploadCount >= 5 && !draft.coverObjectId)" @change="upload($event, 'cover')" /></label><label><span>Галерея</span><input type="file" accept="image/jpeg,image/png" :disabled="uploading || uploadCount >= 5" @change="upload($event, 'gallery')" /></label><label><span>Документ</span><input type="file" :disabled="uploading || uploadCount >= 5" @change="upload($event, 'document')" /></label><small>{{ uploadCount }} з 5 файлів</small></div>
        <div v-if="current?.media.cover || current?.media.gallery.length || current?.media.documents.length" class="petition-editor__existing-files"><b>Поточні файли</b><button v-if="current.media.cover" type="button" @click="download(current.media.cover.relationId)">{{ current.media.cover.originalName }} · {{ petitionFileSize(current.media.cover.byteSize) }}</button><button v-for="file in [...current.media.gallery, ...current.media.documents]" :key="file.relationId" type="button" @click="download(file.relationId)">{{ file.title ?? file.originalName }} · {{ petitionFileSize(file.byteSize) }}</button></div>
      </form>
    </UCard>

    <UCard v-if="current?.lifecycle === 'pending-moderation'">
      <template #header><h2>Рішення модератора</h2></template>
      <div class="petition-editor__moderation"><div><h3>Оприлюднити</h3><p>Сервер встановить дату, дедлайн, поріг і створить подію життєвого циклу.</p><UButton :loading="saving" @click="publish">Почати збір підписів</UButton></div><div><h3>Відхилити</h3><UFormField label="Обов’язкова причина"><UTextarea v-model="rejectReason" maxlength="1000" :rows="4" /></UFormField><UButton color="error" :disabled="!rejectReason.trim()" :loading="saving" @click="reject">Відхилити петицію</UButton></div></div>
    </UCard>

    <UCard v-if="current?.lifecycle === 'collecting'">
      <template #header><h2>Завершення збору</h2></template><p>Команда доступна лише після збереженого дедлайну. Сервер сам визначає, чи набрано поріг.</p><UButton :loading="saving" @click="complete">Перевірити дедлайн і завершити</UButton>
    </UCard>

    <UCard v-if="current?.lifecycle === 'awaiting-response'">
      <template #header><h2>Офіційна відповідь</h2></template>
      <div class="petition-editor__answer"><UFormField label="Тип відповідального" required><USelect v-model="responsibleKind" value-key="value" :items="[{ label: 'Структурний підрозділ', value: 'community-structure-unit' }, { label: 'Комунальне підприємство', value: 'enterprise' }]" @update:model-value="responsibleId = ''" /></UFormField><UFormField label="Відповідальний" required><USelect v-model="responsibleId" value-key="value" :items="responsibleOptions" /></UFormField><UFormField label="Текст відповіді" required><RichTextEditor v-model="response" /></UFormField><label class="petition-editor__response-upload"><span>Додати файл відповіді</span><input type="file" :disabled="uploading || responseAttachments.length >= 5" @change="upload($event, 'response')" /></label><ul><li v-for="(file, index) in responseAttachments" :key="file.objectId"><b>{{ objectNames[file.objectId] }}</b><UButton size="sm" color="error" variant="ghost" @click="responseAttachments.splice(index, 1)">Прибрати</UButton></li></ul><UButton :loading="saving" @click="answer">Оприлюднити відповідь</UButton></div>
    </UCard>

    <UCard v-if="current">
      <template #header><h2>Історія станів</h2></template>
      <ol class="petition-editor__history"><li v-for="event in current.history" :key="event.id"><time :datetime="event.createdAt">{{ formatPetitionDateTime(event.createdAt) }}</time><div><b>{{ event.from ? petitionLifecycleLabels[event.from] : 'Створено' }} → {{ petitionLifecycleLabels[event.to] }}</b><span>{{ event.actor.displayName }}{{ event.imported ? ' · імпорт' : '' }}</span><p v-if="event.reason">{{ event.reason }}</p></div></li></ol>
    </UCard>

    <UCard v-if="current?.responseHtml"><template #header><h2>Оприлюднена відповідь</h2></template><PetitionRichText :html="current.responseHtml" /></UCard>
  </main>
</template>

<style scoped>
.petition-editor > header { display: flex; gap: var(--dv-space-5); align-items: end; justify-content: space-between; }
.petition-editor > header p,.petition-editor > header h1,.petition-editor > header span,.petition-editor h2,.petition-editor h3 { margin: 0; }
.petition-editor > header p { color: var(--ui-primary); font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); letter-spacing: var(--dv-tracking-caps); text-transform: uppercase; }
.petition-editor > header h1 { max-width: 800px; margin: var(--dv-space-1) 0; font-size: var(--dv-title-page); letter-spacing: var(--dv-tracking-tight); line-height: var(--dv-leading-tight); }
.petition-editor > header span,.petition-editor__card-title span { color: var(--ui-text-muted); }
.petition-editor > header > div:last-child { display: flex; gap: var(--dv-space-2); }
.petition-editor__summary { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--dv-space-3); }
.petition-editor__summary b,.petition-editor__summary span,.petition-editor__summary small { display: block; }
.petition-editor__summary span,.petition-editor__summary small { margin-top: var(--dv-space-1); color: var(--ui-text-muted); font-size: var(--dv-text-2xs); }
.petition-editor__card-title { display: flex; gap: var(--dv-space-4); align-items: end; justify-content: space-between; }
.petition-editor__card-title span { font-size: var(--dv-text-xs); }
.petition-editor__content,.petition-editor__answer { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--dv-space-4); }
.petition-editor__uploads { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--dv-space-2); }
.petition-editor__uploads input,.petition-editor__response-upload input { min-width: 0; max-width: 100%; }
.petition-editor__uploads label,.petition-editor__response-upload { display: grid; gap: var(--dv-space-2); padding: var(--dv-space-3); background: var(--ui-bg-elevated); border-top: .25rem solid var(--ui-primary); }
.petition-editor__uploads label > span,.petition-editor__response-upload > span { font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); text-transform: uppercase; }
.petition-editor__uploads small { grid-column: 1 / -1; color: var(--ui-text-muted); }
.petition-editor__existing-files { display: grid; gap: var(--dv-space-2); padding: var(--dv-space-3); background: var(--ui-bg-elevated); }
.petition-editor__existing-files button { padding: var(--dv-space-2); text-align: left; background: var(--ui-bg); border: var(--dv-border-width) solid var(--ui-border); }
.petition-editor__moderation { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--dv-space-3); }
.petition-editor__moderation > div { display: grid; gap: var(--dv-space-3); align-content: start; padding: var(--dv-space-4); border: var(--dv-border-width) solid var(--ui-border); }
.petition-editor__moderation p { margin: 0; color: var(--ui-text-muted); font-size: var(--dv-text-xs); }
.petition-editor__answer > ul { display: grid; gap: var(--dv-space-1); margin: 0; padding: 0; list-style: none; }
.petition-editor__answer > ul li { display: flex; align-items: center; justify-content: space-between; padding: var(--dv-space-2); border: var(--dv-border-width) solid var(--ui-border); }
.petition-editor__history { display: grid; gap: 0; margin: 0; padding: 0; border-left: var(--dv-border-width) solid var(--ui-border); list-style: none; }
.petition-editor__history li { display: grid; grid-template-columns: 11rem minmax(0, 1fr); gap: var(--dv-space-4); padding: var(--dv-space-3) var(--dv-space-4); border-bottom: var(--dv-border-width) solid var(--ui-border); }
.petition-editor__history time,.petition-editor__history span { color: var(--ui-text-muted); font-size: var(--dv-text-xs); }
.petition-editor__history li div { display: grid; gap: var(--dv-space-1); }
.petition-editor__history p { margin: var(--dv-space-1) 0 0; }
@media (max-width: 800px) { .petition-editor__summary { grid-template-columns: repeat(2, minmax(0, 1fr)); } .petition-editor__moderation { grid-template-columns: 1fr; } }
@media (max-width: 600px) { .petition-editor > header { align-items: start; flex-direction: column; } .petition-editor__uploads,.petition-editor__summary { grid-template-columns: minmax(0, 1fr); } .petition-editor__history li { grid-template-columns: 1fr; gap: var(--dv-space-1); } }
</style>
