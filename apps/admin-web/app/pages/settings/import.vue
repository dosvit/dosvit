<script setup lang="ts">
// biome-ignore-all lint/correctness/noUnusedImports lint/correctness/noUnusedVariables: Vue script-setup bindings are consumed by the template.
import { createError } from 'nuxt/app'
import { ref, shallowRef } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import { adminFeatureRegistry } from '@/platform/features'
import { usePlatformClient } from '@/platform/platform-client'
import { usePlatformBootstrap } from '@/platform/use-platform-bootstrap'

const client = usePlatformClient()
const { data } = await usePlatformBootstrap()
if (data.value?.status !== 'ready') throw createError({ statusCode: 503 })
const municipality = data.value.bootstrap.municipality
await client.features.list({}).catch(() => {
  throw createError({
    statusCode: 403,
    message: 'Для імпорту потрібні права керування модулями громади.',
  })
})

type Report = {
  records: number
  features: number
  files: number
  unavailable: number
  unlinkedDocumentFiles: number
  omissions: string[]
  retained: string[]
}
const file = shallowRef<File>()
const confirmed = ref(false)
const busy = ref(false)
const status = ref('')
const percent = ref<number>()
const error = ref('')
const result = ref<Report>()
const format = new Intl.NumberFormat('uk-UA')
const moduleName = (key: string) => adminFeatureRegistry.get(key)?.label ?? key

function choose(event: Event) {
  const input = event.target as HTMLInputElement
  const selected = input.files?.[0]
  if (!selected) return
  input.value = ''
  file.value = undefined
  result.value = undefined
  confirmed.value = false
  error.value = ''
  if (
    !/\.tar$/iu.test(selected.name) ||
    selected.size < 1024 ||
    selected.size > 32 * 1024 ** 3
  ) {
    error.value =
      'Оберіть файл .tar розміром до 32 ГіБ. Розпаковувати його не потрібно.'
    return
  }
  file.value = selected
}

function preventClose(event: BeforeUnloadEvent) {
  event.preventDefault()
  event.returnValue = true
}
onBeforeRouteLeave(() => !busy.value)

async function start() {
  if (!confirmed.value || !file.value || busy.value) return
  busy.value = true
  error.value = ''
  status.value = 'Завантажуємо архів'
  percent.value = 0
  window.addEventListener('beforeunload', preventClose)
  const archive = file.value
  const url = '/rpc/municipality-import'
  const partSize = 8 * 1024 * 1024
  const headers = new Headers({
    'X-Dosvit-Import': 'replace',
    'Content-Type': 'application/x-tar',
  })
  const errors: Record<number, string> = {
    401: 'Увійдіть в адмінку ще раз.',
    403: 'Недостатньо прав для імпорту.',
    409: 'Для цієї громади вже триває імпорт або сеанс завантаження завершився.',
    413: 'Сервер відхилив завеликий файл.',
    502: 'Шлюз утратив зв’язок із сервером. Перевірте стан імпорту перед повторною спробою.',
    503: 'Сховище файлів тимчасово недоступне.',
    504: 'Час очікування вичерпано. Перевірте стан імпорту перед повторною спробою.',
    507: 'На сервері бракує місця для архіву.',
  }
  try {
    for (let offset = 0; offset < archive.size; offset += partSize) {
      const end = Math.min(offset + partSize, archive.size)
      headers.set('Content-Range', `bytes ${offset}-${end - 1}/${archive.size}`)
      const response = await fetch(url, {
        method: 'POST',
        headers,
        body: archive.slice(offset, end),
        redirect: 'error',
      })
      if (response.status === 202) {
        const part = await response.json()
        if (part.offset !== end || !part.id) throw new Error()
        headers.set('X-Dosvit-Upload', part.id)
        percent.value = Math.floor((end * 100) / archive.size)
        continue
      }
      if (response.status !== 200 || end !== archive.size || !response.body) {
        error.value =
          errors[response.status] ??
          'Не вдалося завантажити архів. Спробуйте ще раз.'
        return
      }
      status.value = 'Перевіряємо архів і вкладення'
      percent.value = undefined
      const reader = response.body
        .pipeThrough(new TextDecoderStream())
        .getReader()
      let pending = ''
      while (true) {
        const chunk = await reader.read()
        if (chunk.done) break
        const lines = (pending + chunk.value).split('\n')
        pending = lines.pop() ?? ''
        for (const line of lines) {
          const update = JSON.parse(line)
          if (update.stage === 'records')
            status.value = 'Читаємо дані · ' + moduleName(update.feature)
          if (update.stage === 'apply')
            status.value = 'Імпортуємо · ' + moduleName(update.feature)
          if (update.stage === 'files') {
            status.value =
              'Зберігаємо вкладення · ' +
              format.format(update.current) +
              ' з ' +
              format.format(update.total)
            percent.value = update.total
              ? Math.floor((update.current * 100) / update.total)
              : undefined
          }
          if (update.stage === 'error') error.value = update.message
          if (update.stage === 'complete') result.value = update
        }
      }
    }
    if (result.value) {
      // Refreshing the shell unmounts this page and discards the report.
      // Feature pages load their own data when the operator navigates there.
      file.value = undefined
    } else if (!error.value) throw new Error()
  } catch {
    error.value =
      'Зв’язок із сервером перервано. Перевірте стан даних перед повторною спробою.'
  } finally {
    if (error.value && headers.has('X-Dosvit-Upload')) {
      headers.delete('Content-Range')
      void fetch(url, { method: 'DELETE', headers }).catch(() => {})
    }
    window.removeEventListener('beforeunload', preventClose)
    busy.value = false
    confirmed.value = false
  }
}
</script>

<template>
  <section class="dv-page dv-stack is-cozy import-page">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">{{ municipality.name }}</p>
        <h1 class="dv-page-header__title">Імпорт даних</h1>
        <p class="dv-page-header__lead">Перенесіть матеріали та вкладення зі старої версії Досвіту.</p>
      </div>
    </header>
    <UAlert v-if="result" color="success" icon="i-lucide-circle-check" title="Імпорт завершено"
      :description="'Модулів в архіві — '+result.features+'. Вихідних записів — '+format.format(result.records)+'. Вкладень — '+format.format(result.files)+'.'" />
    <UAlert v-if="result?.unavailable" color="warning" :title="'Недоступних вкладень в архіві — '+result.unavailable" description="Збережено інформацію про ці файли." />
    <UAlert v-if="result?.unlinkedDocumentFiles" color="warning" :title="'Файлів без прив’язки до документа — '+result.unlinkedDocumentFiles"
      description="Файли збережено. Попросіть відповідального перевірити записи вкладень у вихідному архіві." />
    <UAlert v-if="result?.omissions.length" color="warning" title="У джерелі були пропуски" :description="result.omissions.join(', ')" />
    <UAlert v-if="result?.retained.length" color="warning" title="Частина записів цих модулів збережена лише у вихідному форматі" :description="result.retained.map(moduleName).join(', ')" />
    <UCard>
      <div class="dv-stack is-cozy">
        <label v-if="!busy" class="archive-picker">
          <UIcon name="i-lucide-file-archive" class="size-9 text-primary" aria-hidden="true" />
          <span v-if="file" class="font-semibold">{{ file.name }} · {{ format.format(Math.ceil(file.size/1048576)) }} МіБ</span>
          <span v-else>Оберіть архів громади у форматі .tar до 32 ГіБ. Розпаковувати його не потрібно.</span>
          <span class="font-semibold text-primary">{{ file ? 'Вибрати інший архів' : 'Вибрати архів' }}</span>
          <input type="file" accept=".tar,application/x-tar" class="sr-only" @change="choose" />
        </label>
        <div v-if="busy" class="dv-stack is-cozy" role="status">
          <strong>{{ status }} {{ percent === undefined ? '' : percent+'%' }}</strong>
          <UProgress :model-value="percent ?? null" :aria-label="status" />
          <p>Залиште вкладку відкритою до завершення імпорту.</p>
        </div>
        <UAlert v-if="error" color="error" icon="i-lucide-circle-alert" :title="error" role="alert" />
        <template v-if="file && !busy">
          <UAlert color="warning" icon="i-lucide-triangle-alert" title="Поточні дані буде замінено"
            description="Імпорт замінює дані модулів з архіву. Для цих модулів буде видалено наявні відповіді на опитування, відгуки на вакансії та громадські обговорення з коментарями. Перевірте резервну копію. Скасувати імпорт після завершення неможливо." />
          <UCheckbox v-model="confirmed" :label="'Підтверджую заміну даних громади «'+municipality.name+'»'" />
          <div><UButton :disabled="!confirmed" icon="i-lucide-upload" @click="start">Імпортувати дані</UButton></div>
        </template>
      </div>
    </UCard>
  </section>
</template>

<style scoped>
.import-page { max-width: 52rem; }
.archive-picker { display: grid; justify-items: center; text-align: center; gap: .85rem; padding: 2rem 1rem; border: 1px dashed var(--ui-border-accented); border-radius: var(--ui-radius); cursor: pointer; overflow-wrap: anywhere; }
.archive-picker:hover, .archive-picker:focus-within { background: var(--ui-bg-muted); border-color: var(--ui-primary); }
</style>
