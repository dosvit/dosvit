<script setup lang="ts">
import { communityStructureFeatureDefinition } from '@dosvit/community-structure/definition'
import {
  type MunicipalityFeedbackSubmit,
  municipalityFeedbackSubmitSchema,
} from '@dosvit/contracts/municipality-profile'
import { maximumStoredObjectUploadBytes } from '@dosvit/contracts/stored-objects'
import { createError, useAsyncData, useHead } from 'nuxt/app'
import { computed, reactive, ref } from 'vue'

import { useMunicipalityProfileClient } from '../../use-municipality-profile-client'

const client = useMunicipalityProfileClient()
const { data: remoteProfile, error: profileError } = await useAsyncData(
  'municipality-profile',
  () => client.get({}),
)

if (!remoteProfile.value) {
  throw createError({
    statusCode: 503,
    message: 'Контакти громади тимчасово недоступні',
    cause: profileError.value,
  })
}

const profile = remoteProfile.value
const draft = reactive<Omit<MunicipalityFeedbackSubmit, 'personalDataConsent'>>(
  {
    name: '',
    email: '',
    subject: '',
    message: '',
    attachmentObjectIds: [],
  },
)
const personalDataConsent = ref(false)
const attachmentFiles = ref<
  Record<string, { readonly name: string; readonly sizeBytes: number }>
>({})
const validationMessages = ref<string[]>([])
const submissionError = ref('')
const submittedAt = ref<string | null>(null)
const saving = ref(false)
const uploading = ref(false)
const phoneHref = (phone: string): string =>
  `tel:${phone.replace(/[^\d+]/gu, '')}`
const mapHref = computed(
  () =>
    `https://www.openstreetmap.org/?mlat=${profile.latitude}&mlon=${profile.longitude}#map=15/${profile.latitude}/${profile.longitude}`,
)
const formattedUpdatedAt = new Intl.DateTimeFormat('uk-UA', {
  dateStyle: 'long',
  timeZone: 'Europe/Kyiv',
}).format(new Date(profile.updatedAt))
const socialLinks = computed(() =>
  [
    { key: 'facebook', label: 'Facebook', url: profile.socialLinks.facebook },
    { key: 'twitter', label: 'X / Twitter', url: profile.socialLinks.twitter },
    { key: 'youtube', label: 'YouTube', url: profile.socialLinks.youtube },
    {
      key: 'instagram',
      label: 'Instagram',
      url: profile.socialLinks.instagram,
    },
  ].filter((item): item is { key: string; label: string; url: string } =>
    Boolean(item.url),
  ),
)

const uploadAttachment = async (event: Event): Promise<void> => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || draft.attachmentObjectIds.length >= 3) return
  const currentSize = Object.values(attachmentFiles.value).reduce(
    (total, attachment) => total + attachment.sizeBytes,
    0,
  )
  if (currentSize + file.size > maximumStoredObjectUploadBytes) {
    submissionError.value =
      'Загальний розмір усіх файлів не може перевищувати 10 МБ.'
    return
  }
  uploading.value = true
  submissionError.value = ''
  try {
    const object = await client.feedback.upload({ file })
    draft.attachmentObjectIds.push(object.id)
    attachmentFiles.value = {
      ...attachmentFiles.value,
      [object.id]: {
        name: object.originalName,
        sizeBytes: object.sizeBytes,
      },
    }
  } catch {
    submissionError.value =
      'Файл не завантажено. Дозволено JPEG або PDF розміром до 10 МБ.'
  } finally {
    uploading.value = false
  }
}

const removeAttachment = (objectId: string): void => {
  const index = draft.attachmentObjectIds.indexOf(objectId)
  if (index >= 0) draft.attachmentObjectIds.splice(index, 1)
  const next = { ...attachmentFiles.value }
  delete next[objectId]
  attachmentFiles.value = next
}

const submitFeedback = async (): Promise<void> => {
  validationMessages.value = []
  submissionError.value = ''
  submittedAt.value = null
  const parsed = municipalityFeedbackSubmitSchema.safeParse({
    ...draft,
    personalDataConsent: personalDataConsent.value,
  })
  if (!parsed.success) {
    validationMessages.value = parsed.error.issues.map((issue) =>
      issue.path.length > 0
        ? `${issue.path.join('.')}: ${issue.message}`
        : issue.message,
    )
    return
  }
  saving.value = true
  try {
    const receipt = await client.feedback.submit(parsed.data)
    submittedAt.value = receipt.submittedAt
    Object.assign(draft, {
      name: '',
      email: '',
      subject: '',
      message: '',
      attachmentObjectIds: [],
    })
    personalDataConsent.value = false
    attachmentFiles.value = {}
  } catch {
    submissionError.value =
      'Звернення не надіслано. Перевірте поля й файли та повторіть спробу.'
  } finally {
    saving.value = false
  }
}

useHead({
  title: `Контакти · ${profile.shortName}`,
  meta: [{ name: 'description', content: profile.description }],
})
</script>

<template>
  <main class="dv-page dv-stack">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">Офіційні відомості</p>
        <h1 class="dv-page-header__title">
          Контакти · {{ profile.contactsTitle }}
        </h1>
        <p class="dv-page-header__lead">{{ profile.description }}</p>
      </div>
      <aside class="dv-page-header__aside contacts-summary">
        <strong>{{ profile.shortName }}</strong>
        <span>{{ profile.addressLine }}</span>
        <a :href="`mailto:${profile.email}`">{{ profile.email }}</a>
        <a :href="phoneHref(profile.phone)">{{ profile.phone }}</a>
      </aside>
    </header>

    <div class="contacts-layout">
      <div class="contacts-sidebar">
        <article v-if="profile.chief" class="dv-card contacts-chief">
          <div class="dv-card__body">
            <p class="dv-eyebrow">Голова громади</p>
            <img
              v-if="profile.chief.photo?.imageUrl"
              class="contacts-chief__photo"
              :src="profile.chief.photo.imageUrl"
              :alt="`Фото: ${profile.chief.name}`"
            />
            <span v-else class="contacts-chief__mark" aria-hidden="true">
              <Icon name="lucide:user-round" />
            </span>
            <strong class="dv-card__title">{{ profile.chief.name }}</strong>
            <span class="dv-card__text">{{ profile.chief.position }}</span>
            <NuxtLink
              class="dv-action"
              :to="`${communityStructureFeatureDefinition.publicPath}/unit/${profile.chief.slug}`"
            >
              Детальніше про голову
              <Icon name="lucide:arrow-right" aria-hidden="true" />
            </NuxtLink>
          </div>
        </article>

        <article
          v-if="profile.hotlineContacts.length || profile.hotlineDescription"
          class="dv-card"
        >
          <div class="dv-card__body">
            <p class="dv-eyebrow">Гаряча лінія</p>
            <a
              v-for="contact in profile.hotlineContacts"
              :key="contact.id"
              class="contacts-hotline"
              :href="phoneHref(contact.phone)"
            >
              <strong>{{ contact.phone }}</strong>
              <span v-if="contact.comment" class="dv-card__text">
                {{ contact.comment }}
              </span>
            </a>
            <p v-if="profile.hotlineDescription" class="dv-hint">
              {{ profile.hotlineDescription }}
            </p>
          </div>
        </article>

        <article v-if="socialLinks.length" class="dv-card">
          <div class="dv-card__body">
            <p class="dv-eyebrow">Громада у соцмережах</p>
            <a
              v-for="item in socialLinks"
              :key="item.key"
              class="dv-action"
              :href="item.url"
              target="_blank"
              rel="noopener noreferrer"
            >
              {{ item.label }}
              <Icon name="lucide:arrow-up-right" aria-hidden="true" />
            </a>
          </div>
        </article>
      </div>

      <div class="dv-stack is-cozy">
        <section>
          <header class="dv-section-header">
            <div>
              <p class="dv-eyebrow">Загальна інформація</p>
              <h2 class="dv-section-header__title">Як нас знайти</h2>
            </div>
          </header>
          <dl class="dv-definition">
            <template v-if="profile.regionName">
              <dt>Область</dt>
              <dd>{{ profile.regionName }}</dd>
            </template>
            <template v-if="profile.administrativeCenterName">
              <dt>Адміністративний центр</dt>
              <dd>{{ profile.administrativeCenterName }}</dd>
            </template>
            <dt>Поштова адреса</dt>
            <dd>{{ profile.addressLine }}</dd>
            <dt>Електронна пошта</dt>
            <dd>
              <a :href="`mailto:${profile.email}`">{{ profile.email }}</a>
            </dd>
            <template v-if="profile.edrpou">
              <dt>ЄДРПОУ</dt>
              <dd>{{ profile.edrpou }}</dd>
            </template>
            <template v-if="profile.koatuu">
              <dt>КОАТУУ</dt>
              <dd>{{ profile.koatuu }}</dd>
            </template>
          </dl>
        </section>

        <section v-if="profile.officeHours.length">
          <header class="dv-section-header">
            <div>
              <p class="dv-eyebrow">Приймальня</p>
              <h2 class="dv-section-header__title">Графік роботи</h2>
            </div>
          </header>
          <ol class="dv-list">
            <li v-for="entry in profile.officeHours" :key="entry.id">
              <div class="dv-list__row">
                <strong>{{ entry.days }}</strong>
                <span class="contacts-hours">
                  <span>{{ entry.workHours }}</span>
                  <small v-if="entry.breakHours" class="dv-card__meta">
                    Перерва {{ entry.breakHours }}
                  </small>
                </span>
              </div>
            </li>
          </ol>
        </section>

        <section class="dv-card contacts-location">
          <div class="dv-card__body">
            <p class="dv-eyebrow">Розташування</p>
            <strong class="dv-card__title">Центр громади на мапі</strong>
            <span class="dv-card__text">{{ profile.addressLine }}</span>
            <a
              class="dv-btn"
              :href="mapHref"
              target="_blank"
              rel="noopener noreferrer"
            >
              Відкрити OpenStreetMap
              <Icon name="lucide:arrow-up-right" aria-hidden="true" />
            </a>
          </div>
        </section>
      </div>
    </div>

    <section v-if="profile.contactsEnabled" class="contacts-feedback">
      <header class="dv-section-header">
        <div>
          <p class="dv-eyebrow">Зворотний зв’язок</p>
          <h2 class="dv-section-header__title">Напишіть громаді</h2>
          <p class="dv-page-header__lead">
            Повідомлення потрапить до відповідальних працівників. Поля зі
            зірочкою обов’язкові.
          </p>
        </div>
      </header>

      <form class="dv-stack is-cozy" @submit.prevent="submitFeedback">
        <div
          v-if="validationMessages.length"
          class="dv-notice is-danger"
          role="alert"
        >
          <div>
            <p class="dv-notice__title">Перевірте форму</p>
            <ul>
              <li v-for="message in validationMessages" :key="message">
                {{ message }}
              </li>
            </ul>
          </div>
        </div>
        <div v-if="submissionError" class="dv-notice is-danger" role="alert">
          {{ submissionError }}
        </div>
        <div v-if="submittedAt" class="dv-notice is-success" role="status">
          <div>
            <p class="dv-notice__title">Дякуємо за звернення.</p>
            <p>Повідомлення зареєстровано та передано громаді.</p>
          </div>
        </div>

        <div class="contacts-fields">
          <label class="dv-field">
            <span class="dv-label">Прізвище, ім’я, по батькові *</span>
            <input
              v-model="draft.name"
              class="dv-input"
              maxlength="100"
              required
              autocomplete="name"
            />
            <small class="dv-hint">{{ draft.name.length }}/100</small>
          </label>
          <label class="dv-field">
            <span class="dv-label">Електронна пошта *</span>
            <input
              v-model="draft.email"
              class="dv-input"
              type="email"
              maxlength="254"
              required
              autocomplete="email"
            />
          </label>
          <label class="dv-field contacts-fields__wide">
            <span class="dv-label">Тема *</span>
            <input
              v-model="draft.subject"
              class="dv-input"
              maxlength="100"
              required
            />
            <small class="dv-hint">{{ draft.subject.length }}/100</small>
          </label>
          <label class="dv-field contacts-fields__wide">
            <span class="dv-label">Повідомлення *</span>
            <textarea
              v-model="draft.message"
              class="dv-textarea"
              maxlength="5000"
              rows="7"
              required
            />
            <small class="dv-hint">{{ draft.message.length }}/5000</small>
          </label>
        </div>

        <div class="dv-card contacts-files">
          <div class="dv-card__body">
            <div>
              <strong class="dv-card__title">Додаткові файли</strong>
              <p class="dv-hint">До 3 файлів JPEG або PDF, разом до 10 МБ.</p>
            </div>
            <label class="dv-btn contacts-files__picker">
              <span>{{ uploading ? 'Завантаження…' : 'Додати файл' }}</span>
              <input
                type="file"
                accept="image/jpeg,application/pdf,.jpg,.jpeg,.pdf"
                :disabled="uploading || draft.attachmentObjectIds.length >= 3"
                @change="uploadAttachment"
              />
            </label>
            <ul v-if="draft.attachmentObjectIds.length" class="dv-list">
              <li
                v-for="objectId in draft.attachmentObjectIds"
                :key="objectId"
              >
                <div class="dv-list__row">
                  <span>{{ attachmentFiles[objectId]?.name }}</span>
                  <button
                    class="dv-btn is-small"
                    type="button"
                    @click="removeAttachment(objectId)"
                  >
                    Прибрати
                  </button>
                </div>
              </li>
            </ul>
          </div>
        </div>

        <footer class="contacts-submit">
          <label class="contacts-consent">
            <input v-model="personalDataConsent" type="checkbox" />
            <span>
              Погоджуюся на обробку персональних даних для розгляду цього
              звернення.
            </span>
          </label>
          <button
            class="dv-btn is-primary is-large"
            type="submit"
            :disabled="saving || uploading"
          >
            {{ saving ? 'Надсилаємо…' : 'Надіслати звернення' }}
          </button>
        </footer>
      </form>
    </section>

    <footer class="contacts-updated">
      Дані громади оновлено {{ formattedUpdatedAt }}
    </footer>
  </main>
</template>

<style scoped>
.contacts-summary {
  display: grid;
  gap: var(--dv-space-1);
  justify-items: start;
  padding-left: var(--dv-space-4);
  border-left: 3px solid var(--dv-accent);
  font-size: var(--dv-text-sm);
}

.contacts-summary strong {
  font-size: var(--dv-text-md);
}

.contacts-summary span {
  color: var(--dv-text-muted);
}

/* Identity and hotline rail beside the reference data. */
.contacts-layout {
  display: grid;
  gap: var(--dv-space-8);
  align-items: start;
  grid-template-columns: minmax(260px, 320px) minmax(0, 1fr);
}

.contacts-sidebar {
  display: grid;
  gap: var(--dv-space-4);
}

.contacts-chief__photo,
.contacts-chief__mark {
  display: grid;
  width: 100%;
  max-height: 15rem;
  place-items: center;
  aspect-ratio: 4 / 5;
  object-fit: cover;
  color: var(--dv-text-muted);
  background: var(--dv-surface-muted);
  border-radius: var(--dv-radius-sm);
  font-size: var(--dv-text-3xl);
}

.contacts-hotline {
  display: grid;
  gap: 2px;
  color: var(--dv-text);
  text-decoration: none;
}

.contacts-hotline strong {
  color: var(--dv-accent);
  font-size: var(--dv-text-lg);
}

.contacts-hours {
  display: grid;
  gap: 2px;
  justify-items: end;
  text-align: right;
}

.contacts-location .dv-btn {
  justify-self: start;
}

.contacts-feedback {
  padding-top: var(--dv-space-8);
  border-top: var(--dv-border-width) solid var(--dv-border);
}

.contacts-fields {
  display: grid;
  gap: var(--dv-space-4);
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr));
}

.contacts-fields__wide {
  grid-column: 1 / -1;
}

/* The file input itself is hidden; the label is the button. */
.contacts-files__picker {
  justify-self: start;
  cursor: pointer;
}

.contacts-files__picker input {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}

.contacts-submit {
  display: flex;
  gap: var(--dv-space-5);
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
}

.contacts-consent {
  display: flex;
  gap: var(--dv-space-3);
  align-items: flex-start;
  max-width: 42ch;
  font-size: var(--dv-text-sm);
}

.contacts-updated {
  padding-top: var(--dv-space-5);
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
  border-top: var(--dv-border-width) solid var(--dv-border);
}

@media (max-width: 860px) {
  .contacts-layout {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
