<script setup lang="ts">
import { useUnsavedChanges } from '@dosvit/admin-forms/unsaved-changes'
import type { GeocodingSuggestion } from '@dosvit/contracts/geocoding'
import {
  emptyPublicDiscussionDocument,
  type PublicDiscussionConsultationAdminDetail,
  type PublicDiscussionReferenceWrite,
} from '@dosvit/contracts/public-discussions'
import type { TiptapManagedDocument } from '@dosvit/contracts/rich-text'
import GeocodingAddressSearch from '@dosvit/geocoding-ui/vue'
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

type ConsultationDraft = {
  title: string
  description: TiptapManagedDocument
  startsAt: string
  visibility: 'public' | 'hidden'
  initiatorKey: string
  address: {
    displayLabel: string
    country: string
    countryCode: string
    region: string
    district: string
    locality: string
    street: string
    building: string
    apartment: string
    postcode: string
    provider: 'photon' | 'manual'
    providerPlaceId: string
    latitude: string
    longitude: string
  }
  addressNote: string
  actIds: string[]
}

const route = useRoute()
const router = useRouter()
const client = usePublicDiscussionsClient()
const id = typeof route.params.id === 'string' ? route.params.id : null
const isNew = id === null

const defaultStart = (): string => {
  const date = new Date()
  date.setDate(date.getDate() + 7)
  date.setHours(18, 0, 0, 0)
  return toDateTimeLocal(date.toISOString())
}

const draft = ref<ConsultationDraft>({
  title: '',
  description: structuredClone(emptyPublicDiscussionDocument),
  startsAt: defaultStart(),
  visibility: 'public',
  initiatorKey: '',
  address: {
    displayLabel: '',
    country: 'Україна',
    countryCode: 'UA',
    region: '',
    district: '',
    locality: '',
    street: '',
    building: '',
    apartment: '',
    postcode: '',
    provider: 'manual',
    providerPlaceId: '',
    latitude: '',
    longitude: '',
  },
  addressNote: '',
  actIds: [],
})
const savedConsultation = ref<PublicDiscussionConsultationAdminDetail | null>(
  null,
)
const saving = ref(false)
const archiving = ref(false)
const saveError = ref('')
const savedMessage = ref('')
const { markSaved } = useUnsavedChanges(draft)
markSaved()

const { data, error } = await useAsyncData(
  `public-discussions-admin-consultation-${id ?? 'new'}`,
  async () => {
    const [references, acts, consultation] = await Promise.all([
      client.admin.references({}),
      client.admin.acts.list({
        query: '',
        typeIds: [],
        tagIds: [],
        lifecycle: [],
        visibility: [],
        openedFrom: null,
        openedTo: null,
        page: 1,
        pageSize: 50,
        view: 'list',
      }),
      id ? client.admin.consultations.get({ id }) : Promise.resolve(null),
    ])
    return { references, acts, consultation }
  },
)

const encodeInitiator = (
  reference: NonNullable<PublicDiscussionConsultationAdminDetail['initiator']>,
): string =>
  reference.kind === 'community-structure-unit'
    ? `unit:${reference.unit.id}`
    : `enterprise:${reference.enterprise.id}`

watch(
  data,
  (value) => {
    if (!value?.consultation) return
    const consultation = value.consultation
    savedConsultation.value = consultation
    draft.value = {
      title: consultation.title,
      description: structuredClone(consultation.description),
      startsAt: toDateTimeLocal(consultation.startsAt),
      visibility: consultation.visibility,
      initiatorKey: consultation.initiator
        ? encodeInitiator(consultation.initiator)
        : '',
      address: {
        displayLabel: consultation.address.displayLabel,
        country: consultation.address.country ?? '',
        countryCode: consultation.address.countryCode ?? '',
        region: consultation.address.region ?? '',
        district: consultation.address.district ?? '',
        locality: consultation.address.locality,
        street: consultation.address.street,
        building: consultation.address.building,
        apartment: consultation.address.apartment ?? '',
        postcode: consultation.address.postcode ?? '',
        provider: consultation.address.provider,
        providerPlaceId: consultation.address.providerPlaceId ?? '',
        latitude: consultation.address.latitude?.toString() ?? '',
        longitude: consultation.address.longitude?.toString() ?? '',
      },
      addressNote: consultation.addressNote ?? '',
      actIds: consultation.acts.map((act) => act.id),
    }
    markSaved()
  },
  { immediate: true },
)

const initiatorOptions = computed(() => [
  ...(data.value?.references.communityStructureUnits ?? []).map((unit) => ({
    value: `unit:${unit.id}`,
    label: `${unit.label}${unit.position ? ` · ${unit.position}` : ''}`,
  })),
  ...(data.value?.references.enterprises ?? []).map((enterprise) => ({
    value: `enterprise:${enterprise.id}`,
    label: enterprise.title,
  })),
])

function decodeInitiator(value: string): PublicDiscussionReferenceWrite | null {
  if (!value) return null
  const [prefix, referenceId] = value.split(':')
  if (!referenceId) return null
  return prefix === 'unit'
    ? { kind: 'community-structure-unit', id: referenceId }
    : { kind: 'enterprise', id: referenceId }
}

const nullable = (value: string): string | null => value.trim() || null
const nullableCoordinate = (value: string): number | null =>
  value.trim() ? Number(value) : null

const writeInput = () => ({
  title: draft.value.title.trim(),
  description: draft.value.description,
  startsAt: fromDateTimeLocal(draft.value.startsAt),
  visibility: draft.value.visibility,
  initiator: decodeInitiator(draft.value.initiatorKey),
  address: {
    displayLabel: draft.value.address.displayLabel.trim(),
    country: nullable(draft.value.address.country),
    countryCode:
      nullable(draft.value.address.countryCode)?.toUpperCase() ?? null,
    region: nullable(draft.value.address.region),
    district: nullable(draft.value.address.district),
    locality: draft.value.address.locality.trim(),
    street: draft.value.address.street.trim(),
    building: draft.value.address.building.trim(),
    apartment: nullable(draft.value.address.apartment),
    postcode: nullable(draft.value.address.postcode),
    provider: draft.value.address.provider,
    providerPlaceId: nullable(draft.value.address.providerPlaceId),
    latitude: nullableCoordinate(draft.value.address.latitude),
    longitude: nullableCoordinate(draft.value.address.longitude),
  },
  addressNote: nullable(draft.value.addressNote),
  actIds: draft.value.actIds,
})

function selectAddressSuggestion(suggestion: GeocodingSuggestion): void {
  draft.value.address = {
    ...draft.value.address,
    displayLabel: suggestion.displayLabel,
    country: suggestion.country ?? '',
    countryCode: suggestion.countryCode ?? '',
    region: suggestion.region ?? '',
    district: suggestion.district ?? '',
    locality: suggestion.locality ?? '',
    street: suggestion.street ?? '',
    building: suggestion.building ?? '',
    postcode: suggestion.postcode ?? '',
    provider: 'photon',
    providerPlaceId: suggestion.reference ?? '',
    latitude: suggestion.latitude.toString(),
    longitude: suggestion.longitude.toString(),
  }
}

function markAddressManual(): void {
  draft.value.address.provider = 'manual'
  draft.value.address.providerPlaceId = ''
}

async function save(): Promise<void> {
  saving.value = true
  saveError.value = ''
  savedMessage.value = ''
  try {
    const next = savedConsultation.value
      ? await client.admin.consultations.update({
          id: savedConsultation.value.id,
          expectedRevision: savedConsultation.value.revision,
          ...writeInput(),
        })
      : await client.admin.consultations.create(writeInput())
    savedConsultation.value = next
    markSaved()
    savedMessage.value = 'Зустріч збережено.'
    if (isNew)
      await router.replace(`/public-discussions/consultations/${next.id}`)
  } catch {
    saveError.value =
      'Зустріч не збережено. Перевірте дату, обов’язкові поля адреси, пару координат і актуальність версії.'
  } finally {
    saving.value = false
  }
}

async function archive(): Promise<void> {
  if (!savedConsultation.value || !globalThis.confirm('Архівувати цю зустріч?'))
    return
  archiving.value = true
  saveError.value = ''
  try {
    savedConsultation.value = await client.admin.consultations.archive({
      id: savedConsultation.value.id,
      expectedRevision: savedConsultation.value.revision,
    })
    savedMessage.value = 'Зустріч архівовано.'
  } catch {
    saveError.value =
      'Зустріч не архівовано. Оновіть сторінку й спробуйте ще раз.'
  } finally {
    archiving.value = false
  }
}

useHead(() => ({
  title: savedConsultation.value
    ? `${savedConsultation.value.title} · Редагування зустрічі`
    : 'Нова відкрита зустріч',
}))
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy consultation-editor">
    <header class="dv-page-header">
      <div class="dv-page-header__text"><p class="dv-page-header__eyebrow">Зустрічі / {{ isNew ? 'створення' : 'редагування' }}</p><h1 class="dv-page-header__title">{{ isNew ? 'Нова відкрита зустріч' : (savedConsultation?.title ?? 'Зустріч') }}</h1></div>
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
      <section v-if="savedConsultation" class="dv-inverse consultation-editor__statusbar">
        <div><span>Стан зустрічі</span><strong>{{ savedConsultation.archivedAt ? 'Архівована' : savedConsultation.timing === 'upcoming' ? 'Майбутня' : 'Минула' }} · {{ savedConsultation.visibility === 'public' ? 'публічна' : 'прихована' }}</strong><small>Оновлено {{ formatDiscussionDate(savedConsultation.updatedAt) }}</small></div>
        <button v-if="!savedConsultation.archivedAt" type="button" :disabled="archiving" @click="archive">Архівувати</button>
      </section>

      <form class="dv-form consultation-editor__form" @submit.prevent="save">
        <section>
          <header><span>01</span><div><h2>Основне</h2><p>Назва, час, видимість та організатор зустрічі.</p></div></header>
          <label class="wide"><span>Назва *</span><input v-model="draft.title" required maxlength="200" /></label>
          <label><span>Початок *</span><input v-model="draft.startsAt" required type="datetime-local" /></label>
          <label><span>Видимість *</span><select v-model="draft.visibility"><option value="public">Публічна</option><option value="hidden">Прихована</option></select></label>
          <label class="wide"><span>Ініціатор (необов’язково)</span><select v-model="draft.initiatorKey"><option value="">Не вказано</option><option v-for="item in initiatorOptions" :key="item.value" :value="item.value">{{ item.label }}</option></select></label>
        </section>

        <section>
          <header><span>02</span><div><h2>Опис</h2><p>Порядок проведення, формат участі та очікуваний результат.</p></div></header>
          <div class="wide">
            <RichTextEditor
              v-model="draft.description"
              managed-images
              :upload-image="client.uploadObject"
            />
          </div>
        </section>

        <section>
          <header><span>03</span><div><h2>Місце проведення</h2><p>Адреса публікується на сторінці зустрічі.</p></div></header>
          <div class="wide">
            <GeocodingAddressSearch
              :selected-label="draft.address.provider === 'photon' ? draft.address.displayLabel : null"
              label="Знайти місце проведення"
              placeholder="Вулиця, будинок, населений пункт"
              @select="selectAddressSuggestion"
              @manual="markAddressManual"
            />
          </div>
          <div class="consultation-editor__address-fields wide" @input="markAddressManual">
            <label class="wide"><span>Повний підпис адреси *</span><input v-model="draft.address.displayLabel" required maxlength="1000" placeholder="вул. Центральна, 1, м. …" /></label>
            <label><span>Країна</span><input v-model="draft.address.country" maxlength="200" /></label>
            <label><span>Код країни</span><input v-model="draft.address.countryCode" maxlength="2" pattern="[A-Za-z]{2}" /></label>
            <label><span>Область</span><input v-model="draft.address.region" maxlength="300" /></label>
            <label><span>Район</span><input v-model="draft.address.district" maxlength="300" /></label>
            <label><span>Населений пункт *</span><input v-model="draft.address.locality" required maxlength="300" /></label>
            <label><span>Вулиця *</span><input v-model="draft.address.street" required maxlength="300" /></label>
            <label><span>Будинок *</span><input v-model="draft.address.building" required maxlength="80" /></label>
            <label><span>Приміщення</span><input v-model="draft.address.apartment" maxlength="80" /></label>
            <label><span>Поштовий індекс</span><input v-model="draft.address.postcode" maxlength="20" /></label>
            <label><span>Широта</span><input v-model="draft.address.latitude" inputmode="decimal" placeholder="49.1234" /></label>
            <label><span>Довгота</span><input v-model="draft.address.longitude" inputmode="decimal" placeholder="31.1234" /></label>
          </div>
          <label class="wide"><span>Примітка до адреси</span><input v-model="draft.addressNote" maxlength="200" placeholder="Вхід з двору, другий поверх" /></label>
        </section>

        <section>
          <header><span>04</span><div><h2>Матеріали зустрічі</h2><p>Оберіть теми, які учасники мають прочитати заздалегідь.</p></div></header>
          <label class="wide"><span>Обговорення</span><select v-model="draft.actIds" multiple size="8"><option v-for="act in data.acts.items" :key="act.id" :value="act.id">{{ lifecycleLabels[act.lifecycle] }} · {{ act.title }}</option></select></label>
        </section>

        <footer>
          <div><p v-if="saveError" class="dv-notice" role="alert">{{ saveError }}</p><p v-if="savedMessage" class="dv-notice is-success" role="status">{{ savedMessage }}</p></div>
          <NuxtLink to="/public-discussions">Скасувати</NuxtLink>
          <button type="submit" :disabled="saving || !!savedConsultation?.archivedAt">{{ saving ? 'Зберігаємо…' : 'Зберегти зустріч' }}</button>
        </footer>
      </form>
    </template>
  </main>
</template>

<style scoped>

.consultation-editor > header,
.consultation-editor__statusbar,
.consultation-editor__form > footer,
.consultation-editor__form section > header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--dv-space-4);
}

.consultation-editor > header p {
  margin: 0;
  color: var(--dv-text);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.consultation-editor h1 {
  margin: var(--dv-space-1) 0 0;
  color: var(--dv-text);
  font-size: var(--dv-title-page);
  line-height: var(--dv-leading-tight);
}

.consultation-editor a {
  color: var(--dv-text);
  font-weight: var(--dv-weight-bold);
  text-decoration: none;
}

/*
 * The dark panel, its corner and its ink all come from `.dv-inverse`. Painting
 * `--dv-surface-inverse` by hand left every token inside calibrated for paper:
 * the link ink landed on the dark bar at 2.83:1.
 */
.consultation-editor__statusbar {
  padding: var(--dv-space-4) var(--dv-space-5);
}

.consultation-editor__statusbar > div {
  display: grid;
  gap: var(--dv-space-1);
}

/*
 * `--dv-link`, not `--dv-info`: the info colour is a fill as much as an ink and
 * is calibrated against paper, so on this dark bar it measured 2.83:1.
 * `.dv-inverse` restates `--dv-link` for whichever way the panel is facing.
 */
.consultation-editor__statusbar span,
.consultation-editor__statusbar small {
  color: var(--dv-link);
  font-size: var(--dv-text-xs);
}

.consultation-editor button {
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

/*
 * The status bar is a dark panel: `.dv-inverse` turns the page's button ink
 * light, so the button has to drop the paper fill or its label vanishes.
 */
.consultation-editor .consultation-editor__statusbar button {
  border-color: var(--dv-text-inverse-muted);
  color: var(--dv-text-inverse);
  background: transparent;
}

.consultation-editor button:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.consultation-editor__form {
  display: grid;
  gap: var(--dv-space-4);
}

.consultation-editor__form > section {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--dv-space-4);
  padding: clamp(1.25rem, 4vw, 2.2rem);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: 1rem;
  background: var(--dv-surface);
}

.consultation-editor__address-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--dv-space-4);
}

.consultation-editor__form section > header {
  grid-column: 1 / -1;
  align-items: flex-start;
  justify-content: flex-start;
}

.consultation-editor__form section > header > span {
  color: var(--dv-text);
  font-weight: var(--dv-weight-bold);
}

.consultation-editor h2,
.consultation-editor__form section header p {
  margin: 0;
}

.consultation-editor h2 {
  color: var(--dv-text);
}

.consultation-editor__form section header p {
  margin-top: var(--dv-space-1);
  color: var(--dv-text-muted);
  font-size: var(--dv-text-sm);
}

.consultation-editor__form label {
  display: grid;
  gap: var(--dv-space-1);
}

.consultation-editor__form label > span {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
}

.consultation-editor__form input,
.consultation-editor__form select {
  min-height: 2.7rem;
  min-width: 0;
  padding: var(--dv-space-3) var(--dv-space-3);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: 0.55rem;
  background: var(--dv-surface);
  font: inherit;
}

.consultation-editor__form select[multiple] {
  min-height: 11rem;
}

.consultation-editor__form .wide {
  grid-column: 1 / -1;
}

.consultation-editor__form > footer {
  position: sticky;
  bottom: 0;
  padding: var(--dv-space-4);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: 0.8rem;
  background: var(--dv-surface);
  box-shadow: var(--dv-shadow-lg);
}

.consultation-editor__form > footer > div {
  flex: 1;
}

.consultation-editor__form > footer > button {
  border-color: var(--dv-text);
  color: var(--dv-text-inverse);
  background: var(--dv-surface-inverse);
}





@media (max-width: 48rem) {
  .consultation-editor > header,
  .consultation-editor__statusbar,
  .consultation-editor__form > footer {
    align-items: flex-start;
    flex-direction: column;
  }

  .consultation-editor__form > section {
    grid-template-columns: 1fr;
  }

  .consultation-editor__address-fields {
    grid-template-columns: 1fr;
  }
}
</style>
