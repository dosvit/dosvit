<script setup lang="ts">
import {
  type PetitionCreateMine,
  petitionCreateMineSchema,
} from '@dosvit/contracts/petitions'
import RichTextEditor from '@dosvit/rich-text/vue'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@dosvit/ui/components/select'
import { navigateTo, useAsyncData, useHead } from 'nuxt/app'
import { computed, ref } from 'vue'
import { appendPetitionFile, createEmptyPetition } from '../../petitions-form'
import { usePetitionsClient } from '../../use-petitions-client'
import PetitionsPublicNav from '../components/PetitionsPublicNav.vue'

const client = usePetitionsClient()
const { data: initial, error: loadError } = await useAsyncData(
  'petitions-submit-references',
  async () => {
    const [categories, overview] = await Promise.all([
      client.public.activeCategories({}),
      client.public.overview({}),
    ])
    return {
      categories,
      consent: overview.consent,
    }
  },
)

const draft = ref<PetitionCreateMine>(
  createEmptyPetition(initial.value?.categories[0]?.id),
)
const objectNames = ref<Record<string, string>>({})
const validationMessages = ref<string[]>([])
const actionError = ref('')
const saving = ref(false)
const uploading = ref(false)
const attachmentCount = computed(
  () =>
    (draft.value.coverObjectId ? 1 : 0) +
    draft.value.gallery.length +
    draft.value.documents.length,
)

const upload = async (
  event: Event,
  role: 'cover' | 'gallery' | 'document',
): Promise<void> => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || attachmentCount.value >= 5) return
  uploading.value = true
  actionError.value = ''
  try {
    const object = await client.uploadObject(file)
    objectNames.value = { ...objectNames.value, [object.id]: file.name }
    appendPetitionFile(
      draft.value,
      object.id,
      role,
      role === 'cover' ? null : file.name.slice(0, 300),
    )
  } catch {
    actionError.value =
      'Файл не завантажено. Перевірте формат, розмір до 10 МБ і повторіть.'
  } finally {
    uploading.value = false
  }
}

const remove = (role: 'cover' | 'gallery' | 'document', index = 0): void => {
  if (role === 'cover') draft.value.coverObjectId = null
  else if (role === 'gallery') draft.value.gallery.splice(index, 1)
  else draft.value.documents.splice(index, 1)
}

const submit = async (): Promise<void> => {
  validationMessages.value = []
  actionError.value = ''
  const parsed = petitionCreateMineSchema.safeParse(draft.value)
  if (!parsed.success) {
    validationMessages.value = parsed.error.issues.map(
      (issue) => `${issue.path.join('.') || 'форма'}: ${issue.message}`,
    )
    return
  }
  saving.value = true
  try {
    const petition = await client.member.createMine(parsed.data)
    await navigateTo(`/user/petitions?id=${petition.id}`)
  } catch {
    actionError.value =
      'Петицію не подано. Увійдіть до організації громади та перевірте профіль, категорію й файли.'
  } finally {
    saving.value = false
  }
}

useHead({ title: 'Створити електронну петицію · DOSVIT' })
</script>

<template>
  <main class="petition-submit">
    <PetitionsPublicNav />
    <header><div><p>Нова ініціатива</p><h1>Створити<br />петицію</h1></div><aside><b>Перед поданням</b><span>Петиція потрапить на модерацію. Номер і термін збору визначить система.</span><NuxtLink class="dv-section-header__action" to="/petitions/rules">Прочитати правила <Icon name="lucide:arrow-right" aria-hidden="true" /></NuxtLink></aside></header>

    <section v-if="loadError" class="dv-notice" role="alert"><b>Форма не готова</b><span>Не вдалося завантажити дані громади.</span></section>
    <section v-if="!initial?.categories.length" class="dv-notice" role="alert"><b>Категорію неможливо вибрати</b><span>Громада ще не налаштувала активні категорії петицій.</span></section>
    <section v-if="validationMessages.length" class="dv-notice" role="alert"><b>Перевірте форму</b><ul><li v-for="message in validationMessages" :key="message">{{ message }}</li></ul></section>
    <section v-if="actionError" class="dv-notice" role="alert"><b>Не вдалося продовжити</b><span>{{ actionError }}</span></section>

    <form @submit.prevent="submit">
      <section><header><b>01</b><div><p>Основне</p><h2>Сформулюйте пропозицію</h2></div></header><div class="petition-submit__fields"><div><span>Категорія</span><Select v-model="draft.categoryId"><SelectTrigger class="w-full" aria-label="Категорія"><SelectValue placeholder="Оберіть категорію" /></SelectTrigger><SelectContent><SelectItem v-for="category in initial?.categories ?? []" :key="category.id" :value="category.id">{{ category.label }}</SelectItem></SelectContent></Select></div><label><span>Заголовок</span><input v-model="draft.title" maxlength="300" required placeholder="Коротко й конкретно опишіть зміни" /></label><div><span>Текст петиції</span><RichTextEditor v-model="draft.body" /></div></div></section>

      <section><header><b>02</b><div><p>Матеріали</p><h2>Додайте контекст</h2></div></header><div class="petition-submit__uploads"><label><span>Обкладинка</span><input type="file" accept="image/jpeg,image/png" :disabled="uploading || attachmentCount >= 5" @change="upload($event, 'cover')" /></label><label><span>Галерея</span><input type="file" accept="image/jpeg,image/png" :disabled="uploading || attachmentCount >= 5" @change="upload($event, 'gallery')" /></label><label><span>Документ</span><input type="file" accept=".pdf,.doc,.docx,.xls,.xlsx" :disabled="uploading || attachmentCount >= 5" @change="upload($event, 'document')" /></label><p>{{ attachmentCount }} з 5 файлів · кожен до 10 МБ</p><ul><li v-if="draft.coverObjectId"><b>Обкладинка · {{ objectNames[draft.coverObjectId] }}</b><button type="button" @click="remove('cover')">Прибрати</button></li><li v-for="(file, index) in draft.gallery" :key="file.objectId"><b>Зображення · {{ objectNames[file.objectId] }}</b><button type="button" @click="remove('gallery', index)">Прибрати</button></li><li v-for="(file, index) in draft.documents" :key="file.objectId"><b>Документ · {{ objectNames[file.objectId] }}</b><button type="button" @click="remove('document', index)">Прибрати</button></li></ul></div></section>

      <section><header><b>03</b><div><p>Підтвердження</p><h2>Подайте на модерацію</h2></div></header><div class="petition-submit__consent"><div v-if="initial" v-html="initial.consent.contentHtml" /><p v-if="initial">Версія умов: {{ initial.consent.version }}</p><button type="submit" :disabled="saving || uploading || !initial?.categories.length">{{ saving ? 'Надсилаємо…' : 'Подати петицію' }}</button></div></section>
    </form>
  </main>
</template>

<style scoped>
.petition-submit { width: min(100% - (2 * var(--dv-gutter)), var(--dv-content-width)); min-width: 0; margin: 0 auto; padding: var(--dv-section-gap) 0 6rem; color: var(--dv-text); }
.petition-submit > header { display: grid; grid-template-columns: 1.35fr .65fr; gap: var(--dv-space-12); align-items: end; padding: var(--dv-section-gap) 0 3rem; }
.petition-submit > header p,.petition-submit > header h1 { margin: 0; }
.petition-submit > header p,.petition-submit form section > header p { color: var(--dv-accent); font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); letter-spacing: var(--dv-tracking-caps); text-transform: uppercase; }
.petition-submit > header h1 { margin-top: var(--dv-space-3); font-size: var(--dv-title-page); letter-spacing: var(--dv-tracking-tight); line-height: var(--dv-leading-tight); }
.petition-submit > header aside { display: grid; gap: var(--dv-space-2); padding: var(--dv-space-4); background: var(--dv-surface-sunken); border-top: .3rem solid var(--dv-accent); border-radius: var(--dv-radius-md); }
.petition-submit > header aside span { color: var(--dv-text-muted); font-size: var(--dv-text-xs); line-height: var(--dv-leading-normal); }
.petition-submit > header aside a { color: var(--dv-accent); font-weight: var(--dv-weight-bold); }

.petition-submit form { display: grid; gap: var(--dv-space-4); }
.petition-submit form > section { display: grid; min-width: 0; grid-template-columns: minmax(180px, .45fr) minmax(0, 1.55fr); gap: var(--dv-space-8); padding: var(--dv-space-8) 0; border-top: var(--dv-border-width) solid var(--dv-border); }
.petition-submit form section > header { display: grid; min-width: 0; grid-template-columns: auto minmax(0, 1fr); gap: var(--dv-space-3); align-content: start; }
.petition-submit form section > header > b { color: var(--dv-accent); font-size: 2rem; }
.petition-submit form section > header p,.petition-submit form section > header h2 { min-width: 0; overflow-wrap: break-word; margin: 0; }
.petition-submit form section > header h2 { min-width: 0; overflow-wrap: break-word; margin-top: var(--dv-space-1); font-size: 1.7rem; letter-spacing: var(--dv-tracking-tight); }
.petition-submit__fields,.petition-submit__uploads,.petition-submit__consent { display: grid; min-width: 0; gap: var(--dv-space-4); }
.petition-submit__fields label,.petition-submit__fields > div { display: grid; gap: var(--dv-space-1); }
.petition-submit__fields label > span,.petition-submit__fields > div > span,.petition-submit__uploads label > span { font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); text-transform: uppercase; }
.petition-submit__fields input,.petition-submit__fields select { padding: var(--dv-space-3); border: var(--dv-border-width) solid var(--dv-border); font: inherit; }
.petition-submit__uploads { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.petition-submit__uploads label { display: grid; gap: var(--dv-space-2); padding: var(--dv-space-4); background: var(--dv-surface-sunken); border-top: .25rem solid var(--dv-accent); border-radius: var(--dv-radius-md); }
.petition-submit__uploads input[type='file'] { display: block; width: 100%; min-width: 0; max-width: 100%; }
.petition-submit__uploads > p,.petition-submit__uploads > ul { grid-column: 1 / -1; }
.petition-submit__uploads > p { margin: 0; color: var(--dv-text-muted); font-size: var(--dv-text-xs); }
.petition-submit__uploads ul { display: grid; gap: var(--dv-space-2); margin: 0; padding: 0; list-style: none; }
.petition-submit__uploads li { display: flex; justify-content: space-between; padding: var(--dv-space-3); border: var(--dv-border-width) solid var(--dv-border); font-size: var(--dv-text-xs); }
.petition-submit__uploads li button { color: var(--dv-accent); background: transparent; border: 0; }
.petition-submit__consent > div { max-height: 12rem; padding: var(--dv-space-4); overflow: auto; background: var(--dv-surface-sunken); font-size: var(--dv-text-xs); border-radius: var(--dv-radius-md); }
.petition-submit__consent > p { color: var(--dv-text-muted); font-size: var(--dv-text-2xs); }
.petition-submit__consent > button { justify-self: start; padding: .9rem var(--dv-space-5); color: var(--dv-text-inverse); background: var(--dv-accent); border: 0; font: inherit; font-weight: var(--dv-weight-bold); }
.petition-submit__consent > button:disabled { opacity: .55; }
@media (max-width: 750px) { .petition-submit > header,.petition-submit form > section { grid-template-columns: 1fr; } .petition-submit__uploads { grid-template-columns: 1fr; } }

/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
</style>
