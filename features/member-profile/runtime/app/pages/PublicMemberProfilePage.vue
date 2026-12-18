<script setup lang="ts">
import { createLogtoAccountCenterUrl } from '@dosvit/auth-logto/account-center-url'
import { memberProfileUpdateSchema } from '@dosvit/contracts/member-profile'
import { useAsyncData, useHead, useRoute, useRuntimeConfig } from 'nuxt/app'
import { computed, reactive, ref } from 'vue'
import {
  createMemberAddressDraft,
  toMemberProfileAddressWrite,
} from '../../member-address'
import { useMemberProfileClient } from '../../member-profile-client'
import MemberAddressEditor from '../components/MemberAddressEditor.vue'

const client = useMemberProfileClient()
const route = useRoute()
const runtimeConfig = useRuntimeConfig()
const { data: profile, error: loadError } = await useAsyncData(
  'member-profile:self',
  () => client.me.get({}),
)

const form = reactive({
  birthDate: profile.value?.birthDate ?? '',
  registration: createMemberAddressDraft(
    profile.value?.registrationAddress ?? null,
  ),
  living: createMemberAddressDraft(profile.value?.livingAddress ?? null),
  socialStatus: profile.value?.socialStatus ?? '',
  preferentialCategory: profile.value?.preferentialCategory ?? '',
})
const saving = ref(false)
const saved = ref(false)
const actionError = ref('')
const validationMessages = ref<string[]>([])

const addressEntries = [
  { key: 'registration' as const, number: '03', title: 'Адреса реєстрації' },
  { key: 'living' as const, number: '04', title: 'Адреса проживання' },
]

const save = async (): Promise<void> => {
  if (!profile.value) return
  validationMessages.value = []
  actionError.value = ''
  saved.value = false
  const parsed = memberProfileUpdateSchema.safeParse({
    expectedRevision: profile.value.revision,
    birthDate: form.birthDate || null,
    registrationAddress: toMemberProfileAddressWrite(form.registration),
    livingAddress: toMemberProfileAddressWrite(form.living),
    socialStatus: form.socialStatus.trim() || null,
    preferentialCategory: form.preferentialCategory.trim() || null,
  })
  if (!parsed.success) {
    validationMessages.value = parsed.error.issues.map(
      (issue) => `${issue.path.join('.') || 'профіль'}: ${issue.message}`,
    )
    return
  }
  saving.value = true
  try {
    profile.value = await client.me.update(parsed.data)
    saved.value = true
  } catch {
    actionError.value =
      'Профіль не збережено. Оновіть сторінку та повторіть спробу.'
  } finally {
    saving.value = false
  }
}

const unavailable = computed(() => loadError.value || !profile.value)
const accountCenterUrl = computed(() => {
  const endpoint =
    typeof runtimeConfig.public.dosvitLogtoAccountCenterEndpoint === 'string'
      ? runtimeConfig.public.dosvitLogtoAccountCenterEndpoint
      : ''
  const configuredReturnOrigin =
    typeof runtimeConfig.public.dosvitLogtoAccountCenterReturnOrigin ===
    'string'
      ? runtimeConfig.public.dosvitLogtoAccountCenterReturnOrigin
      : ''
  const returnOrigin =
    configuredReturnOrigin || (import.meta.client ? window.location.origin : '')
  return endpoint && returnOrigin
    ? createLogtoAccountCenterUrl(
        endpoint,
        'security',
        new URL(route.fullPath, returnOrigin).href,
      )
    : null
})
useHead({ title: 'Мій профіль громади · DOSVIT' })
</script>

<template>
  <main class="member-profile-page">
    <header>
      <div>
        <p>Особистий кабінет</p>
        <h1>Мій профіль<br />громади</h1>
      </div>
      <aside>
        Дані зберігаються лише в базі вибраної громади. Пароль, вхід, ролі та
        членство залишаються в Logto.
      </aside>
    </header>

    <section v-if="unavailable" class="dv-notice" role="alert">
      <strong>Потрібен вхід до організації громади</strong>
      <span>Увійдіть як її член, щоб переглянути або змінити профіль.</span>
      <a href="/auth/login">
        Увійти через Logto
        <Icon name="lucide:arrow-right" aria-hidden="true" />
      </a>
    </section>

    <form v-else-if="profile" @submit.prevent="save">
      <section class="member-profile-page__identity">
        <header><b>01</b><div><p>Logto</p><h2>Особа й контакти</h2></div></header>
        <div class="member-profile-page__identity-body">
          <dl>
            <div><dt>Ім’я</dt><dd>{{ profile.displayName }}</dd></div>
            <div><dt>Email</dt><dd>{{ profile.email ?? 'Не вказано в Logto' }}</dd></div>
            <div><dt>Телефон</dt><dd>{{ profile.phone ?? 'Не вказано в Logto' }}</dd></div>
          </dl>
          <a
            v-if="accountCenterUrl"
            class="member-profile-page__account-center"
            :href="accountCenterUrl"
          >
            Пароль, MFA, способи входу та активні сесії
            <Icon name="lucide:arrow-right" aria-hidden="true" />
          </a>
        </div>
      </section>

      <section>
        <header><b>02</b><div><p>Особисті дані</p><h2>Відомості для заяв</h2></div></header>
        <div class="member-profile-page__fields">
          <label><span>Дата народження</span><input v-model="form.birthDate" type="date" min="1900-01-01" /></label>
          <label><span>Соціальний статус, необов’язково</span><input v-model="form.socialStatus" maxlength="300" /></label>
          <label><span>Пільгова категорія, необов’язково</span><input v-model="form.preferentialCategory" maxlength="300" /></label>
          <small>Ці поля використовуються лише коли конкретний сервіс громади вимагає їх для перевірки подання.</small>
        </div>
      </section>

      <section v-for="entry in addressEntries" :key="entry.key">
        <header><b>{{ entry.number }}</b><div><p>Адреса</p><h2>{{ entry.title }}</h2></div></header>
        <MemberAddressEditor v-model="form[entry.key]" />
      </section>

      <section v-if="validationMessages.length || actionError || saved" class="member-profile-page__feedback" aria-live="polite">
        <strong v-if="saved">Профіль збережено.</strong>
        <strong v-if="actionError">{{ actionError }}</strong>
        <ul v-if="validationMessages.length"><li v-for="message in validationMessages" :key="message">{{ message }}</li></ul>
      </section>
      <footer><button type="submit" :disabled="saving">{{ saving ? 'Зберігаємо…' : 'Зберегти профіль' }}</button><small>Зміни фіксуються в журналі аудиту без копіювання значень полів.</small></footer>
    </form>
  </main>
</template>

<style scoped>
.member-profile-page { width: min(100% - (2 * var(--dv-gutter)), var(--dv-content-width)); margin: 0 auto; padding: var(--dv-section-gap) 0 7rem; color: var(--dv-text); }
.member-profile-page > header { display: grid; grid-template-columns: 1.25fr .75fr; gap: var(--dv-space-12); align-items: end; padding-bottom: var(--dv-space-12); border-bottom: var(--dv-border-width) solid var(--dv-border); }
.member-profile-page p,.member-profile-page h1,.member-profile-page h2 { margin: 0; }
.member-profile-page > header p,.member-profile-page form section header p { color: var(--dv-accent); font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); letter-spacing: var(--dv-tracking-caps); text-transform: uppercase; }
.member-profile-page h1 { margin-top: var(--dv-space-3); font-size: var(--dv-title-page); line-height: var(--dv-leading-tight); letter-spacing: var(--dv-tracking-tight); }
.member-profile-page > header aside { padding: var(--dv-space-5); background: var(--dv-surface-sunken); border-top: .3rem solid var(--dv-accent); line-height: var(--dv-leading-normal); border-radius: var(--dv-radius-md); }
.member-profile-page form { display: grid; }
.member-profile-page form > section { display: grid; grid-template-columns: minmax(190px, .45fr) minmax(0, 1.55fr); gap: var(--dv-space-8); padding: var(--dv-space-8) 0; border-bottom: var(--dv-border-width) solid var(--dv-border); }
.member-profile-page form section > header { display: grid; grid-template-columns: auto 1fr; gap: var(--dv-space-3); align-content: start; }
.member-profile-page form section > header b { color: var(--dv-accent); font-size: 2rem; }
.member-profile-page form section h2 { margin-top: var(--dv-space-1); font-size: 1.65rem; letter-spacing: var(--dv-tracking-tight); }
.member-profile-page__identity dl { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--dv-space-2); margin: 0; }
.member-profile-page__identity dl div { padding: var(--dv-space-4); background: var(--dv-surface-sunken); border-radius: var(--dv-radius-md); }
.member-profile-page dt { color: var(--dv-text-muted); font-size: var(--dv-text-2xs); text-transform: uppercase; }
.member-profile-page dd { margin: var(--dv-space-1) 0 0; overflow-wrap: anywhere; font-weight: var(--dv-weight-bold); }
.member-profile-page__account-center { display: inline-flex; align-items: center; justify-content: center; gap: var(--dv-space-2); margin-top: var(--dv-space-4); padding: .85rem var(--dv-space-4); color: var(--dv-link); border: var(--dv-border-width) solid currentColor; font-weight: var(--dv-weight-bold); text-decoration: none; }
.member-profile-page__account-center:hover { color: var(--dv-text-inverse); background: var(--dv-link); }
.member-profile-page__fields { display: grid; gap: var(--dv-space-4); margin: 0; padding: 0; border: 0; }
.member-profile-page label { display: grid; gap: var(--dv-space-1); }
.member-profile-page label > span { font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); text-transform: uppercase; }
.member-profile-page input { min-width: 0; padding: var(--dv-space-3); background: var(--dv-surface); border: var(--dv-border-width) solid var(--dv-border); font: inherit; border-radius: var(--dv-radius-md); }
.member-profile-page__notice,.member-profile-page__feedback { display: grid; gap: var(--dv-space-2); margin-top: var(--dv-space-8); padding: var(--dv-space-5); background: var(--dv-accent-soft); border-left: .35rem solid var(--dv-accent); border-radius: var(--dv-radius-md); }

.member-profile-page footer { display: flex; gap: var(--dv-space-4); align-items: center; padding-top: var(--dv-space-8); }
.member-profile-page footer button { padding: .9rem var(--dv-space-5); color: var(--dv-text-inverse); background: var(--dv-accent); border: 0; font: inherit; font-weight: var(--dv-weight-bold); }
.member-profile-page footer button:disabled { opacity: .55; }
.member-profile-page small { color: var(--dv-text-muted); line-height: var(--dv-leading-snug); }
@media (max-width: 760px) { .member-profile-page > header,.member-profile-page form > section { grid-template-columns: 1fr; } .member-profile-page__identity dl { grid-template-columns: 1fr; } .member-profile-page footer { align-items: start; flex-direction: column; } }

/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
</style>
