<script setup lang="ts">
import { useUnsavedChanges } from '@dosvit/admin-forms/unsaved-changes'
import { staffProfileUpdateSchema } from '@dosvit/contracts/staff-profile'
import { ORPCError } from '@orpc/client'
import { createError, useAsyncData, useHead } from 'nuxt/app'
import { reactive, ref } from 'vue'
import { useStaffProfileClient } from '../../staff-profile-client'

function isStaffProfileAuthorizationError(error: unknown): boolean {
  let current = error
  while (current instanceof Error) {
    if (
      current instanceof ORPCError &&
      (current.code === 'UNAUTHORIZED' || current.code === 'FORBIDDEN')
    ) {
      return true
    }
    current = current.cause
  }
  return false
}

const client = useStaffProfileClient()
const { data: profile, error: loadError } = await useAsyncData(
  'staff-profile:self',
  () => client.me.get({}),
)
if (!profile.value) {
  const authorizationError = isStaffProfileAuthorizationError(loadError.value)
  throw createError({
    statusCode: authorizationError ? 403 : 503,
    message: authorizationError
      ? 'Недостатньо прав для профілю працівника'
      : 'Профіль працівника тимчасово недоступний',
    cause: loadError.value,
  })
}
const form = reactive({ position: profile.value?.position ?? '' })
const saving = ref(false)
const notice = ref('')
const actionError = ref('')
const { markSaved } = useUnsavedChanges(form)
markSaved()

const save = async (): Promise<void> => {
  if (!profile.value) return
  notice.value = ''
  actionError.value = ''
  const input = staffProfileUpdateSchema.parse({
    expectedRevision: profile.value.revision,
    position: form.position.trim() || null,
  })
  saving.value = true
  try {
    profile.value = await client.me.update(input)
    form.position = profile.value.position ?? ''
    markSaved()
    notice.value = 'Профіль працівника збережено.'
  } catch {
    actionError.value =
      'Не вдалося зберегти профіль. Оновіть сторінку й повторіть спробу.'
  } finally {
    saving.value = false
  }
}

useHead({ title: 'Мій профіль працівника · DOSVIT' })
</script>

<template>
  <main class="staff-profile-page">
    <header>
      <div>
        <p>Команда громади</p>
        <h1>Мій профіль працівника</h1>
        <span>
          Цей запис окремий від профілю мешканця й зберігається тільки в базі
          поточної громади.
        </span>
      </div>
      <UBadge color="neutral" variant="subtle">Logto + база громади</UBadge>
    </header>

    <UAlert
      v-if="loadError || !profile"
      color="error"
      variant="subtle"
      title="Профіль працівника недоступний"
      description="Потрібна роль manager, admin або platform-operator у поточній організації Logto."
    />

    <form v-else class="staff-profile-card" @submit.prevent="save">
      <section>
        <p class="staff-profile-card__eyebrow">Обліковий запис Logto</p>
        <dl>
          <div><dt>Ім’я</dt><dd>{{ profile.displayName }}</dd></div>
          <div><dt>Email</dt><dd>{{ profile.email ?? 'Не вказано' }}</dd></div>
          <div><dt>Телефон</dt><dd>{{ profile.phone ?? 'Не вказано' }}</dd></div>
        </dl>
      </section>

      <section>
        <label for="staff-position">Посада у громаді</label>
        <UInput
          id="staff-position"
          v-model="form.position"
          name="position"
          maxlength="300"
          placeholder="Наприклад, керівниця відділу цифровізації"
          size="xl"
        />
        <small>
          Ролі та повноваження змінюються на сторінці «Команда та доступ», а не
          в цьому полі.
        </small>
      </section>

      <UAlert
        v-if="notice || actionError"
        :color="actionError ? 'error' : 'success'"
        variant="subtle"
        :title="actionError || notice"
      />
      <footer>
        <UButton type="submit" size="lg" :loading="saving">Зберегти</UButton>
        <small>Зміни фіксуються в журналі аудиту без копіювання значення посади.</small>
      </footer>
    </form>
  </main>
</template>

<style scoped>
.staff-profile-page { display: grid; gap: var(--dv-space-6); max-width: 920px; margin: 0 auto; padding: var(--dv-section-gap); color: var(--dv-text); }
.staff-profile-page > header { display: flex; gap: var(--dv-space-8); align-items: start; justify-content: space-between; padding-bottom: var(--dv-space-6); border-bottom: var(--dv-border-width) solid var(--dv-border); }
.staff-profile-page h1,.staff-profile-page p { margin: 0; }
.staff-profile-page h1 { margin: var(--dv-space-2) 0 .7rem; font-size: var(--dv-title-page); line-height: var(--dv-leading-tight); letter-spacing: var(--dv-tracking-tight); }
.staff-profile-page header p,.staff-profile-card__eyebrow { color: var(--dv-accent); font-size: var(--dv-text-xs); font-weight: var(--dv-weight-bold); letter-spacing: var(--dv-tracking-caps); text-transform: uppercase; }
.staff-profile-page header span,.staff-profile-page small { color: var(--dv-text-muted); line-height: var(--dv-leading-normal); }
.staff-profile-card { display: grid; gap: var(--dv-space-6); padding: clamp(1.2rem, 3vw, 2.2rem); background: var(--dv-surface); border-top: .35rem solid var(--dv-accent); box-shadow: var(--dv-shadow-lg); border-radius: var(--dv-radius-md); }
.staff-profile-card section { display: grid; gap: var(--dv-space-3); }
.staff-profile-card dl { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--dv-space-3); margin: 0; }
.staff-profile-card dl div { padding: var(--dv-space-4); background: var(--dv-surface-sunken); border-radius: var(--dv-radius-md); }
.staff-profile-card dt,.staff-profile-card label { color: var(--dv-text-muted); font-size: var(--dv-text-xs); font-weight: var(--dv-weight-bold); text-transform: uppercase; }
.staff-profile-card dd { margin: var(--dv-space-1) 0 0; overflow-wrap: anywhere; font-weight: var(--dv-weight-bold); }
.staff-profile-card footer { display: flex; gap: var(--dv-space-4); align-items: center; justify-content: space-between; }
@media (max-width: 720px) { .staff-profile-page > header,.staff-profile-card footer { align-items: stretch; flex-direction: column; } .staff-profile-card dl { grid-template-columns: 1fr; } }

/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
</style>
