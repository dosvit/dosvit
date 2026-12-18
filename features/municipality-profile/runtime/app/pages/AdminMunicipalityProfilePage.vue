<script setup lang="ts">
import { useUnsavedChanges } from '@dosvit/admin-forms/unsaved-changes'
import {
  type MunicipalityProfile,
  type MunicipalityProfileUpdate,
  municipalityProfileUpdateSchema,
} from '@dosvit/contracts/municipality-profile'
import { createError, useAsyncData, useHead } from 'nuxt/app'
import { reactive, ref } from 'vue'

import { normalizeMunicipalityProfileDraft } from '../../municipality-profile-form'
import { useMunicipalityProfileClient } from '../../use-municipality-profile-client'
import MunicipalityProfileAdminNav from '../components/MunicipalityProfileAdminNav.vue'

const client = useMunicipalityProfileClient()
const { data: remoteProfile, error: profileError } = await useAsyncData(
  'municipality-profile-admin',
  () => client.get({}),
)
if (!remoteProfile.value) {
  throw createError({
    statusCode: 503,
    message: 'Профіль громади тимчасово недоступний',
    cause: profileError.value,
  })
}

const toUpdate = (profile: MunicipalityProfile): MunicipalityProfileUpdate => ({
  name: profile.name,
  shortName: profile.shortName,
  description: profile.description,
  email: profile.email,
  phone: profile.phone,
  addressLine: profile.addressLine,
  latitude: profile.latitude,
  longitude: profile.longitude,
  regionName: profile.regionName,
  administrativeCenterName: profile.administrativeCenterName,
  edrpou: profile.edrpou,
  koatuu: profile.koatuu,
  contactsTitle: profile.contactsTitle,
  contactsEnabled: profile.contactsEnabled,
  hotlineDescription: profile.hotlineDescription,
  hotlineContacts: profile.hotlineContacts.map((item) => ({ ...item })),
  officeHours: profile.officeHours.map((item) => ({ ...item })),
  socialLinks: { ...profile.socialLinks },
})

const draft = reactive<MunicipalityProfileUpdate>(toUpdate(remoteProfile.value))
const notice = ref('')
const validationMessages = ref<string[]>([])
const saving = ref(false)
const { hasChanges, markSaved } = useUnsavedChanges(draft)

const addHotline = (): void => {
  draft.hotlineContacts.push({
    phone: '',
    comment: null,
    sortOrder: (draft.hotlineContacts.length + 1) * 10,
  })
}
const removeHotline = (index: number): void => {
  draft.hotlineContacts.splice(index, 1)
}
const addOfficeHours = (): void => {
  draft.officeHours.push({
    days: '',
    workHours: '',
    breakHours: null,
    sortOrder: (draft.officeHours.length + 1) * 10,
  })
}
const removeOfficeHours = (index: number): void => {
  draft.officeHours.splice(index, 1)
}

const saveProfile = async (): Promise<void> => {
  notice.value = ''
  validationMessages.value = []
  const parsed = municipalityProfileUpdateSchema.safeParse(
    normalizeMunicipalityProfileDraft(draft),
  )
  if (!parsed.success) {
    validationMessages.value = parsed.error.issues.map(
      (issue) => `${issue.path.join('.') || 'форма'}: ${issue.message}`,
    )
    return
  }
  saving.value = true
  try {
    const saved = await client.update(parsed.data)
    Object.assign(draft, toUpdate(saved))
    markSaved()
    notice.value = 'Контакти громади збережено й опубліковано.'
  } catch {
    notice.value =
      'Не вдалося зберегти зміни. Перевірте доступ і повторіть спробу.'
  } finally {
    saving.value = false
  }
}

useHead({ title: 'Контакти громади · Адміністрування' })
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy profile-admin">
    <MunicipalityProfileAdminNav />
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">Дані громади</p>
        <h1 class="dv-page-header__title">Контакти та приймальня</h1>
        <span class="dv-page-header__lead">
          Офіційні контакти, гаряча лінія, графік роботи й соціальні канали,
          які бачать мешканці.
        </span>
      </div>
      <label class="visibility-switch">
        <input v-model="draft.contactsEnabled" type="checkbox" />
        <span>Розділ контактів активний</span>
      </label>
    </header>

    <div v-if="validationMessages.length" class="admin-notice admin-notice--error" role="alert">
      <b>Перевірте поля</b>
      <ul><li v-for="message in validationMessages" :key="message">{{ message }}</li></ul>
    </div>
    <div v-if="notice" class="admin-notice" role="status">{{ notice }}</div>

    <form class="profile-form" @submit.prevent="saveProfile">
      <section>
        <header><b>01</b><div><p>Представлення</p><h2>Назва та опис</h2></div></header>
        <div class="fields">
          <label class="wide"><span>Повна назва</span><input v-model="draft.name" maxlength="200" required autocomplete="organization" /></label>
          <label><span>Коротка назва</span><input v-model="draft.shortName" maxlength="200" required /></label>
          <label><span>Заголовок контактів</span><input v-model="draft.contactsTitle" maxlength="255" required /></label>
          <label class="wide"><span>Опис громади</span><textarea v-model="draft.description" maxlength="100000" rows="5" /></label>
        </div>
      </section>

      <section>
        <header><b>02</b><div><p>Офіційні дані</p><h2>Адреса та реквізити</h2></div></header>
        <div class="fields">
          <label class="wide"><span>Поштова адреса</span><input v-model="draft.addressLine" maxlength="500" required autocomplete="street-address" /></label>
          <label><span>Область</span><input v-model="draft.regionName" maxlength="200" /></label>
          <label><span>Адміністративний центр</span><input v-model="draft.administrativeCenterName" maxlength="200" /></label>
          <label><span>Загальний телефон</span><input v-model="draft.phone" maxlength="40" required autocomplete="tel" /></label>
          <label><span>Електронна пошта</span><input v-model="draft.email" maxlength="254" type="email" required autocomplete="email" /></label>
          <label><span>ЄДРПОУ</span><input v-model="draft.edrpou" maxlength="8" inputmode="numeric" /></label>
          <label><span>КОАТУУ</span><input v-model="draft.koatuu" maxlength="20" inputmode="numeric" /></label>
          <label><span>Широта</span><input v-model.number="draft.latitude" type="number" min="-90" max="90" step="0.0000001" required /></label>
          <label><span>Довгота</span><input v-model.number="draft.longitude" type="number" min="-180" max="180" step="0.0000001" required /></label>
        </div>
      </section>

      <section>
        <header><b>03</b><div><p>Телефони</p><h2>Гаряча лінія</h2><span>Порядок рядків зберігається на публічній сторінці.</span></div></header>
        <div class="repeatable">
          <label class="wide"><span>Особливості роботи гарячої лінії</span><input v-model="draft.hotlineDescription" maxlength="500" /></label>
          <article v-for="(contact, index) in draft.hotlineContacts" :key="contact.id ?? `new-contact-${index}`">
            <label><span>Телефон</span><input v-model="contact.phone" maxlength="40" required /></label>
            <label><span>Пояснення</span><input v-model="contact.comment" maxlength="300" /></label>
            <button type="button" @click="removeHotline(index)">Прибрати</button>
          </article>
          <button type="button" class="add-row" @click="addHotline"><UIcon name="i-lucide-plus" aria-hidden="true" /> Додати телефон</button>
        </div>
      </section>

      <section>
        <header><b>04</b><div><p>Приймальня</p><h2>Графік роботи</h2></div></header>
        <div class="repeatable">
          <article v-for="(entry, index) in draft.officeHours" :key="entry.id ?? `new-hours-${index}`" class="hours-row">
            <label><span>Дні</span><input v-model="entry.days" maxlength="100" required placeholder="Понеділок — четвер" /></label>
            <label><span>Робочі години</span><input v-model="entry.workHours" maxlength="100" required placeholder="08:00–17:00" /></label>
            <label><span>Перерва</span><input v-model="entry.breakHours" maxlength="100" placeholder="12:00–12:45" /></label>
            <button type="button" @click="removeOfficeHours(index)">Прибрати</button>
          </article>
          <button type="button" class="add-row" @click="addOfficeHours"><UIcon name="i-lucide-plus" aria-hidden="true" /> Додати рядок графіка</button>
        </div>
      </section>

      <section>
        <header><b>05</b><div><p>Соціальні канали</p><h2>Посилання громади</h2></div></header>
        <div class="fields">
          <label><span>Facebook</span><input v-model="draft.socialLinks.facebook" type="url" maxlength="2048" placeholder="https://…" /></label>
          <label><span>X / Twitter</span><input v-model="draft.socialLinks.twitter" type="url" maxlength="2048" placeholder="https://…" /></label>
          <label><span>YouTube</span><input v-model="draft.socialLinks.youtube" type="url" maxlength="2048" placeholder="https://…" /></label>
          <label><span>Instagram</span><input v-model="draft.socialLinks.instagram" type="url" maxlength="2048" placeholder="https://…" /></label>
        </div>
      </section>

      <footer>
        <span>{{ hasChanges ? 'Є незбережені зміни.' : 'Показано опубліковані дані.' }}</span>
        <button type="submit" :disabled="!hasChanges || saving">{{ saving ? 'Збереження…' : 'Зберегти й опублікувати' }}</button>
      </footer>
    </form>
  </main>
</template>

<style scoped>
.profile-admin__heading p,.profile-form section > header p { margin: 0; color: var(--ui-primary, var(--dv-accent)); font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); letter-spacing: var(--dv-tracking-caps); text-transform: uppercase; }

.profile-admin__heading > div > span,.profile-form section > header span { display: block; max-width: 680px; color: var(--ui-text-muted, var(--dv-text-muted)); font-size: var(--dv-text-sm); line-height: var(--dv-leading-normal); }
.visibility-switch { display: flex; gap: var(--dv-space-2); align-items: center; flex: 0 0 auto; padding: var(--dv-space-3); background: var(--ui-bg-elevated, var(--dv-surface)); border: var(--dv-border-width) solid var(--ui-border, var(--dv-border)); font-size: var(--dv-text-xs); font-weight: var(--dv-weight-bold); }
.profile-form { overflow: hidden; background: var(--ui-bg, var(--dv-surface)); border: var(--dv-border-width) solid var(--ui-border, var(--dv-border)); }
.profile-form > section { display: grid; grid-template-columns: minmax(190px, .55fr) minmax(0, 1.45fr); gap: clamp(1.5rem, 5vw, 4rem); padding: var(--dv-section-gap); }
.profile-form > section + section { border-top: var(--dv-border-width) solid var(--ui-border, var(--dv-border)); }
.profile-form section > header { display: grid; grid-template-columns: auto 1fr; gap: var(--dv-space-3); align-content: start; }
.profile-form section > header > b { color: var(--ui-primary, var(--dv-accent)); font-size: var(--dv-text-2xl); }
.profile-form section > header h2 { margin: var(--dv-space-1) 0 var(--dv-space-2); font-size: var(--dv-text-xl); letter-spacing: var(--dv-tracking-tight); }
.fields { display: grid; grid-template-columns: repeat(2, 1fr); gap: var(--dv-space-4); }
.fields label,.repeatable > label,.repeatable article label { display: grid; gap: var(--dv-space-1); }
.fields label > span,.repeatable label > span { font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); }
.fields input,.fields textarea,.repeatable input { width: 100%; padding: var(--dv-space-3); color: var(--ui-text, var(--dv-text)); background: var(--ui-bg-elevated, var(--dv-surface)); border: var(--dv-border-width) solid var(--ui-border-accented, var(--dv-border)); font: inherit; }
.fields textarea { resize: vertical; }
.wide { grid-column: 1 / -1; }
.repeatable { display: grid; gap: var(--dv-space-3); }
.repeatable article { display: grid; grid-template-columns: 1fr 1.4fr auto; gap: var(--dv-space-3); align-items: end; padding: var(--dv-space-4); background: var(--ui-bg-muted, var(--dv-surface-sunken)); }
.repeatable article.hours-row { grid-template-columns: 1.2fr 1fr 1fr auto; }
.repeatable article > button { padding: var(--dv-space-3); color: var(--ui-error, var(--dv-text)); background: transparent; border: var(--dv-border-width) solid currentColor; font: inherit; font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); cursor: pointer; }
.add-row { justify-self: start; padding: var(--dv-space-3) var(--dv-space-4); color: var(--ui-primary, var(--dv-accent)); background: transparent; border: var(--dv-border-width) solid currentColor; font: inherit; font-size: var(--dv-text-xs); font-weight: var(--dv-weight-bold); cursor: pointer; }
.profile-form > footer { display: flex; gap: var(--dv-space-4); align-items: center; justify-content: space-between; padding: 1rem var(--dv-section-gap); background: var(--ui-bg-muted, var(--dv-surface-sunken)); border-top: var(--dv-border-width) solid var(--ui-border, var(--dv-border)); }
.profile-form > footer span { color: var(--ui-text-muted, var(--dv-text-muted)); font-size: var(--dv-text-xs); }
.profile-form > footer button { padding: var(--dv-space-3) var(--dv-space-4); color: var(--dv-text-inverse); background: var(--ui-primary, var(--dv-accent)); border: 0; font: inherit; font-weight: var(--dv-weight-bold); cursor: pointer; }
.profile-form > footer button:disabled { opacity: .5; }
.admin-notice { margin-bottom: var(--dv-space-4); padding: var(--dv-space-3) var(--dv-space-4); background: var(--ui-bg-elevated, var(--dv-surface)); border-left: .3rem solid var(--ui-primary, var(--dv-accent)); font-size: var(--dv-text-xs); }
.admin-notice--error { border-color: var(--ui-error, var(--dv-accent)); }
.admin-notice ul { margin: var(--dv-space-1) 0 0; padding-left: var(--dv-space-4); }
@media (max-width: 820px) { .profile-form > section { grid-template-columns: 1fr; } .repeatable article,.repeatable article.hours-row { grid-template-columns: 1fr 1fr; } }
@media (max-width: 600px) { .profile-admin__heading,.profile-form > footer { align-items: stretch; flex-direction: column; } .visibility-switch { align-self: stretch; } .fields,.repeatable article,.repeatable article.hours-row { grid-template-columns: 1fr; } .wide { grid-column: auto; } }
</style>
