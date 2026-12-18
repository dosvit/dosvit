<script setup lang="ts">
import { useUnsavedChangesRegistry } from '@dosvit/admin-forms/unsaved-changes'
import type {
  PetitionCategory,
  PetitionReceptionPoint,
  PetitionReceptionPointWrite,
} from '@dosvit/contracts/petitions'
import { ukrainianPlural } from '@dosvit/localization'
import { useAsyncData } from 'nuxt/app'
import { reactive, ref } from 'vue'
import { usePetitionsClient } from '../../use-petitions-client'
import PetitionsAdminNav from '../components/PetitionsAdminNav.vue'

const client = usePetitionsClient()
const recordForms = {
  one: 'запис',
  few: 'записи',
  many: 'записів',
} as const
const scheduleRowForms = {
  one: 'рядок графіка',
  few: 'рядки графіка',
  many: 'рядків графіка',
} as const
const contactForms = {
  one: 'контакт',
  few: 'контакти',
  many: 'контактів',
} as const
const { data, error, pending, refresh } = await useAsyncData(
  'petitions-admin-dictionaries',
  async () => {
    const [categories, receptionPoints] = await Promise.all([
      client.admin.categories.list({ includeInactive: true }),
      client.admin.receptionPoints.list({ includeInactive: true }),
    ])
    return { categories, receptionPoints }
  },
)
const actionError = ref('')
const actionMessage = ref('')
const saving = ref(false)

const categoryDraft = reactive({
  code: '',
  label: '',
  color: '#d9232e',
  position: 0,
})
const editingCategory = ref<PetitionCategory | null>(null)
const categoryEdit = reactive({
  code: '',
  label: '',
  color: '#d9232e',
  position: 0,
})

const emptyReceptionPoint = (): PetitionReceptionPointWrite => ({
  name: '',
  address: {
    displayLabel: '',
    provider: 'manual',
    providerPlaceId: null,
    country: 'Україна',
    countryCode: 'UA',
    region: null,
    district: null,
    locality: null,
    street: null,
    building: null,
    apartment: null,
    postcode: null,
    latitude: null,
    longitude: null,
  },
  schedules: [],
  contacts: [],
  position: 0,
})
const receptionDraft = ref(emptyReceptionPoint())
const editingReception = ref<PetitionReceptionPoint | null>(null)
const receptionEdit = ref<PetitionReceptionPointWrite>(emptyReceptionPoint())
const drafts = useUnsavedChangesRegistry()
drafts.register('petition-category-create', categoryDraft)
drafts.register('petition-category-edit', categoryEdit)
drafts.register('petition-reception-create', receptionDraft)
drafts.register('petition-reception-edit', receptionEdit)

const succeed = async (message: string): Promise<void> => {
  actionMessage.value = message
  await refresh()
}
const run = async (
  operation: () => Promise<unknown>,
  message: string,
): Promise<void> => {
  saving.value = true
  actionError.value = ''
  actionMessage.value = ''
  try {
    await operation()
    await succeed(message)
  } catch {
    actionError.value =
      'Дію не виконано. Перевірте унікальність, обов’язкові поля та актуальність редакції.'
  } finally {
    saving.value = false
  }
}

const createCategory = (): Promise<void> =>
  run(async () => {
    await client.admin.categories.create({
      code: categoryDraft.code.trim().toLowerCase(),
      label: categoryDraft.label.trim(),
      color: categoryDraft.color.toLowerCase(),
      position: categoryDraft.position,
    })
    Object.assign(categoryDraft, {
      code: '',
      label: '',
      color: '#d9232e',
      position: (data.value?.categories.length ?? 0) * 10,
    })
    drafts.markSaved('petition-category-create')
  }, 'Категорію створено.')

const beginCategoryEdit = (category: PetitionCategory): void => {
  if (!drafts.canDiscard('petition-category-edit')) return
  editingCategory.value = category
  Object.assign(categoryEdit, {
    code: category.code,
    label: category.label,
    color: category.color,
    position: category.position,
  })
  drafts.markSaved('petition-category-edit')
}

const updateCategory = (): Promise<void> =>
  run(async () => {
    if (!editingCategory.value) return
    await client.admin.categories.update({
      id: editingCategory.value.id,
      expectedRevision: editingCategory.value.revision,
      code: categoryEdit.code.trim().toLowerCase(),
      label: categoryEdit.label.trim(),
      color: categoryEdit.color.toLowerCase(),
      position: categoryEdit.position,
    })
    editingCategory.value = null
    drafts.markSaved('petition-category-edit')
  }, 'Категорію оновлено.')

const setCategoryActive = (
  category: PetitionCategory,
  active: boolean,
): Promise<void> =>
  run(
    () =>
      active
        ? client.admin.categories.reactivate({
            id: category.id,
            expectedRevision: category.revision,
          })
        : client.admin.categories.deactivate({
            id: category.id,
            expectedRevision: category.revision,
          }),
    active ? 'Категорію відновлено.' : 'Категорію деактивовано.',
  )

const addSchedule = (draft: PetitionReceptionPointWrite): void => {
  draft.schedules.push({
    displayDays: '',
    displayTime: '',
    normalizedDay: null,
    startsAt: null,
    endsAt: null,
    position: draft.schedules.length * 10,
  })
}
const addContact = (draft: PetitionReceptionPointWrite): void => {
  draft.contacts.push({
    kind: 'phone',
    value: '',
    position: draft.contacts.length * 10,
  })
}

const createReception = (): Promise<void> =>
  run(async () => {
    await client.admin.receptionPoints.create(receptionDraft.value)
    receptionDraft.value = emptyReceptionPoint()
    drafts.markSaved('petition-reception-create')
  }, 'Пункт прийому створено.')

const beginReceptionEdit = (point: PetitionReceptionPoint): void => {
  if (!drafts.canDiscard('petition-reception-edit')) return
  editingReception.value = point
  receptionEdit.value = {
    name: point.name,
    address: {
      ...structuredClone(point.address),
      provider:
        point.address.provider === 'legacy-unverified'
          ? 'manual'
          : point.address.provider,
      providerPlaceId:
        point.address.provider === 'legacy-unverified'
          ? null
          : point.address.providerPlaceId,
    },
    schedules: point.schedules.map(
      ({
        id,
        displayDays,
        displayTime,
        normalizedDay,
        startsAt,
        endsAt,
        position,
      }) => ({
        id,
        displayDays,
        displayTime,
        normalizedDay,
        startsAt,
        endsAt,
        position,
      }),
    ),
    contacts: point.contacts.map(({ id, kind, value, position }) => ({
      id,
      kind,
      value,
      position,
    })),
    position: point.position,
  }
  drafts.markSaved('petition-reception-edit')
}

const updateReception = (): Promise<void> =>
  run(async () => {
    if (!editingReception.value) return
    await client.admin.receptionPoints.update({
      id: editingReception.value.id,
      expectedRevision: editingReception.value.revision,
      ...receptionEdit.value,
    })
    editingReception.value = null
    drafts.markSaved('petition-reception-edit')
  }, 'Пункт прийому оновлено.')

const setReceptionActive = (
  point: PetitionReceptionPoint,
  active: boolean,
): Promise<void> =>
  run(
    () =>
      active
        ? client.admin.receptionPoints.reactivate({
            id: point.id,
            expectedRevision: point.revision,
          })
        : client.admin.receptionPoints.deactivate({
            id: point.id,
            expectedRevision: point.revision,
          }),
    active ? 'Пункт прийому відновлено.' : 'Пункт прийому деактивовано.',
  )
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy petition-dictionaries">
    <PetitionsAdminNav />
    <header class="dv-page-header"><div class="dv-page-header__text"><p class="dv-page-header__eyebrow">Довідники</p><h1 class="dv-page-header__title">Категорії та пункти прийому</h1><span class="dv-page-header__lead">Використані записи зберігаються в історії; замість видалення їх можна деактивувати.</span></div></header>
    <UAlert v-if="error || actionError" color="error" title="Дію не виконано" :description="actionError || 'Довідники не завантажено.'" />
    <UAlert v-if="actionMessage" color="success" title="Готово" :description="actionMessage" />

    <section><header><div><p>Теми петицій</p><h2>Категорії</h2></div><span>{{ pending ? 'Оновлюємо…' : `${data?.categories.length ?? 0} ${ukrainianPlural(data?.categories.length ?? 0, recordForms)}` }}</span></header><div class="dv-layout is-rail-start petition-dictionaries__layout"><UCard><template #header><h3>Нова категорія</h3></template><form @submit.prevent="createCategory"><UFormField label="Код" required><UInput v-model="categoryDraft.code" maxlength="100" placeholder="miskyi-prostir" /></UFormField><UFormField label="Назва" required><UInput v-model="categoryDraft.label" maxlength="200" /></UFormField><UFormField label="Колір" required><div class="petition-dictionaries__color"><input v-model="categoryDraft.color" type="color" aria-label="Колір категорії" /><UInput v-model="categoryDraft.color" maxlength="7" /></div></UFormField><UFormField label="Позиція"><UInput v-model.number="categoryDraft.position" type="number" min="0" /></UFormField><UButton type="submit" :loading="saving">Створити</UButton></form></UCard><ul><li v-for="category in data?.categories ?? []" :key="category.id" :data-inactive="!category.isActive"><i :style="{ background: category.color }" /><div><b>{{ category.label }}</b><small>{{ category.code }} · позиція {{ category.position }}</small></div><span>{{ category.isActive ? 'Активна' : 'Неактивна' }}</span><div><UButton size="sm" color="neutral" variant="ghost" @click="beginCategoryEdit(category)">Змінити</UButton><UButton size="sm" :color="category.isActive ? 'error' : 'success'" variant="ghost" @click="setCategoryActive(category, !category.isActive)">{{ category.isActive ? 'Вимкнути' : 'Відновити' }}</UButton></div></li></ul></div></section>

    <section><header><div><p>Допомога мешканцям</p><h2>Пункти прийому</h2></div><span>{{ data?.receptionPoints.length ?? 0 }} {{ ukrainianPlural(data?.receptionPoints.length ?? 0, recordForms) }}</span></header><div class="dv-layout is-rail-start petition-dictionaries__layout"><UCard><template #header><h3>Новий пункт</h3></template><form @submit.prevent="createReception"><UFormField label="Назва" required><UInput v-model="receptionDraft.name" maxlength="300" /></UFormField><UFormField label="Адреса одним рядком" required><UInput v-model="receptionDraft.address.displayLabel" maxlength="1000" /></UFormField><UFormField label="Населений пункт"><UInput v-model="receptionDraft.address.locality" maxlength="300" /></UFormField><UFormField label="Вулиця"><UInput v-model="receptionDraft.address.street" maxlength="300" /></UFormField><UFormField label="Будинок"><UInput v-model="receptionDraft.address.building" maxlength="80" /></UFormField><UFormField label="Позиція"><UInput v-model.number="receptionDraft.position" type="number" min="0" /></UFormField><div class="petition-dictionaries__nested"><b>Графік</b><UButton type="button" size="sm" color="neutral" variant="ghost" @click="addSchedule(receptionDraft)"><UIcon name="i-lucide-plus" aria-hidden="true" /> Рядок</UButton><div v-for="(schedule, index) in receptionDraft.schedules" :key="index"><UInput v-model="schedule.displayDays" placeholder="Пн–Пт" /><UInput v-model="schedule.displayTime" placeholder="09:00–17:00" /><UButton type="button" icon="i-lucide-x" color="error" variant="ghost" @click="receptionDraft.schedules.splice(index, 1)" /></div></div><div class="petition-dictionaries__nested"><b>Контакти</b><UButton type="button" size="sm" color="neutral" variant="ghost" @click="addContact(receptionDraft)"><UIcon name="i-lucide-plus" aria-hidden="true" /> Контакт</UButton><div v-for="(contact, index) in receptionDraft.contacts" :key="index"><USelect v-model="contact.kind" value-key="value" :items="[{ label: 'Телефон', value: 'phone' }, { label: 'Email', value: 'email' }]" /><UInput v-model="contact.value" /><UButton type="button" icon="i-lucide-x" color="error" variant="ghost" @click="receptionDraft.contacts.splice(index, 1)" /></div></div><UButton type="submit" :loading="saving">Створити пункт</UButton></form></UCard><ul><li v-for="point in data?.receptionPoints ?? []" :key="point.id" :data-inactive="!point.isActive"><i class="petition-dictionaries__pin"><UIcon name="i-lucide-map-pin" aria-hidden="true" /></i><div><b>{{ point.name }}</b><small>{{ point.address.displayLabel }} · {{ point.schedules.length }} {{ ukrainianPlural(point.schedules.length, scheduleRowForms) }} · {{ point.contacts.length }} {{ ukrainianPlural(point.contacts.length, contactForms) }}</small></div><span>{{ point.isActive ? 'Активний' : 'Неактивний' }}</span><div><UButton size="sm" color="neutral" variant="ghost" @click="beginReceptionEdit(point)">Змінити</UButton><UButton size="sm" :color="point.isActive ? 'error' : 'success'" variant="ghost" @click="setReceptionActive(point, !point.isActive)">{{ point.isActive ? 'Вимкнути' : 'Відновити' }}</UButton></div></li></ul></div></section>

    <UModal :open="editingCategory !== null" title="Редагування категорії" @update:open="editingCategory = null"><template #body><form class="petition-dictionaries__modal" @submit.prevent="updateCategory"><UFormField label="Код"><UInput v-model="categoryEdit.code" /></UFormField><UFormField label="Назва"><UInput v-model="categoryEdit.label" /></UFormField><UFormField label="Колір"><div class="petition-dictionaries__color"><input v-model="categoryEdit.color" type="color" /><UInput v-model="categoryEdit.color" /></div></UFormField><UFormField label="Позиція"><UInput v-model.number="categoryEdit.position" type="number" min="0" /></UFormField><div><UButton type="button" color="neutral" variant="outline" @click="editingCategory = null">Скасувати</UButton><UButton type="submit" :loading="saving">Зберегти</UButton></div></form></template></UModal>

    <UModal :open="editingReception !== null" title="Редагування пункту прийому" @update:open="editingReception = null"><template #body><form class="petition-dictionaries__modal" @submit.prevent="updateReception"><UFormField label="Назва"><UInput v-model="receptionEdit.name" /></UFormField><UFormField label="Адреса"><UInput v-model="receptionEdit.address.displayLabel" /></UFormField><UFormField label="Населений пункт"><UInput v-model="receptionEdit.address.locality" /></UFormField><UFormField label="Вулиця"><UInput v-model="receptionEdit.address.street" /></UFormField><UFormField label="Будинок"><UInput v-model="receptionEdit.address.building" /></UFormField><UFormField label="Позиція"><UInput v-model.number="receptionEdit.position" type="number" min="0" /></UFormField><div class="petition-dictionaries__nested"><b>Графік</b><UButton type="button" size="sm" color="neutral" variant="ghost" @click="addSchedule(receptionEdit)"><UIcon name="i-lucide-plus" aria-hidden="true" /> Рядок</UButton><div v-for="(schedule, index) in receptionEdit.schedules" :key="schedule.id ?? index"><UInput v-model="schedule.displayDays" /><UInput v-model="schedule.displayTime" /><UButton type="button" icon="i-lucide-x" color="error" variant="ghost" @click="receptionEdit.schedules.splice(index, 1)" /></div></div><div class="petition-dictionaries__nested"><b>Контакти</b><UButton type="button" size="sm" color="neutral" variant="ghost" @click="addContact(receptionEdit)"><UIcon name="i-lucide-plus" aria-hidden="true" /> Контакт</UButton><div v-for="(contact, index) in receptionEdit.contacts" :key="contact.id ?? index"><USelect v-model="contact.kind" value-key="value" :items="[{ label: 'Телефон', value: 'phone' }, { label: 'Email', value: 'email' }]" /><UInput v-model="contact.value" /><UButton type="button" icon="i-lucide-x" color="error" variant="ghost" @click="receptionEdit.contacts.splice(index, 1)" /></div></div><div><UButton type="button" color="neutral" variant="outline" @click="editingReception = null">Скасувати</UButton><UButton type="submit" :loading="saving">Зберегти</UButton></div></form></template></UModal>
  </main>
</template>

<style scoped>
.petition-dictionaries > header p,.petition-dictionaries > header h1,.petition-dictionaries > header span,.petition-dictionaries section > header p,.petition-dictionaries section > header h2,.petition-dictionaries h3 { margin: 0; }
.petition-dictionaries > header p,.petition-dictionaries section > header p { color: var(--ui-primary); font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); letter-spacing: var(--dv-tracking-caps); text-transform: uppercase; }
.petition-dictionaries > header h1 { margin: var(--dv-space-1) 0; font-size: var(--dv-title-page); letter-spacing: var(--dv-tracking-tight); }
.petition-dictionaries > header span,.petition-dictionaries section > header span { color: var(--ui-text-muted); }
.petition-dictionaries > section { display: grid; gap: var(--dv-space-3); }
.petition-dictionaries section > header { display: flex; align-items: end; justify-content: space-between; }
.petition-dictionaries section > header h2 { margin-top: var(--dv-space-1); font-size: 2rem; letter-spacing: var(--dv-tracking-tight); }

.petition-dictionaries form,.petition-dictionaries__modal { display: grid; gap: var(--dv-space-3); }
.petition-dictionaries__color { display: grid; grid-template-columns: 2.5rem 1fr; gap: var(--dv-space-2); }
.petition-dictionaries__color input[type='color'] { width: 2.5rem; height: 2.2rem; border: var(--dv-border-width) solid var(--ui-border); }
.petition-dictionaries ul { display: grid; gap: 0; margin: 0; padding: 0; overflow: hidden; background: var(--ui-bg); border: var(--dv-border-width) solid var(--ui-border); border-radius: .55rem; list-style: none; }
.petition-dictionaries li { display: grid; grid-template-columns: auto 1fr auto auto; gap: var(--dv-space-3); align-items: center; padding: var(--dv-space-3); border-bottom: var(--dv-border-width) solid var(--ui-border); }
.petition-dictionaries li[data-inactive='true'] { background: var(--ui-bg-elevated); box-shadow: inset 3px 0 var(--dv-text-muted); }
.petition-dictionaries li > i:not(.petition-dictionaries__pin) { width: .75rem; height: .75rem; border-radius: 50%; }
.petition-dictionaries__pin { color: var(--ui-primary); font-size: var(--dv-text-xl); font-style: normal; }
.petition-dictionaries li small { display: block; margin-top: var(--dv-space-1); color: var(--ui-text-muted); }
.petition-dictionaries li > span { color: var(--ui-text-muted); font-size: var(--dv-text-2xs); }
.petition-dictionaries li > div:last-child { display: flex; gap: var(--dv-space-1); }
.petition-dictionaries__nested { display: grid; grid-template-columns: 1fr auto; gap: var(--dv-space-2); padding-top: var(--dv-space-2); border-top: var(--dv-border-width) solid var(--ui-border); }
.petition-dictionaries__nested > div { display: grid; grid-template-columns: 1fr 1fr auto; grid-column: 1 / -1; gap: var(--dv-space-1); }
.petition-dictionaries__modal > div:last-child { display: flex; gap: var(--dv-space-2); justify-content: end; }
@media (max-width: 850px) { .petition-dictionaries__layout { grid-template-columns: 1fr; } }
@media (max-width: 600px) { .petition-dictionaries li { grid-template-columns: auto 1fr; } .petition-dictionaries li > span,.petition-dictionaries li > div:last-child { grid-column: 2; } }
</style>
