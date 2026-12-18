<script setup lang="ts">
import {
  type EnterpriseSelectableStatus,
  type EnterpriseWrite,
  enterpriseWriteSchema,
} from '@dosvit/contracts/enterprises-registry'
import type { GeocodingSuggestion } from '@dosvit/contracts/geocoding'
import GeocodingAddressSearch from '@dosvit/geocoding-ui/vue'
import { useDosvitContractClient } from '@dosvit/nuxt-orpc'
import { createVueSafeClientFacade } from '@dosvit/nuxt-orpc/vue-safe-client'
import { navigateTo, useAsyncData, useRoute } from 'nuxt/app'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'

import { enterprisesRegistryFeatureDefinition } from '../../../definition'
import {
  createEmptyEnterprise,
  enterpriseDetailToWrite,
} from '../../enterprise-form'
import { useEnterprisesRegistryClient } from '../../use-enterprises-registry-client'
import EnterpriseMaterialsEditor from '../components/EnterpriseMaterialsEditor.vue'

const route = useRoute()
const client = useEnterprisesRegistryClient()
const { geography: loadGeography } = createVueSafeClientFacade({
  geography: useDosvitContractClient().platform.geography,
})
const enterpriseId =
  typeof route.params.enterpriseId === 'string'
    ? route.params.enterpriseId
    : null
const isCreating = enterpriseId === null

const { data: initialData, error: loadError } = await useAsyncData(
  `enterprises-registry-admin-form:${enterpriseId ?? 'new'}`,
  async () => {
    const [sectors, ownershipTypes, geography, enterprise] = await Promise.all([
      client.dictionaries.sectors.list({}),
      client.dictionaries.ownershipTypes.list({}),
      loadGeography({}),
      enterpriseId
        ? client.admin.get({ id: enterpriseId })
        : Promise.resolve(null),
    ])
    return { sectors, ownershipTypes, geography, enterprise }
  },
)

const draft = ref<EnterpriseWrite>(
  initialData.value?.enterprise
    ? enterpriseDetailToWrite(initialData.value.enterprise)
    : createEmptyEnterprise(),
)
const createStatus = ref<EnterpriseSelectableStatus>('inactive')
const phonesText = ref(draft.value.phones.join('\n'))
const emailsText = ref(draft.value.emails.join('\n'))
const validationMessages = ref<string[]>([])
const saveError = ref('')
const saving = ref(false)

const original = initialData.value?.enterprise ?? null
const isArchived = original?.status === 'archived'
const statusOptions = [
  { label: 'Неактивне — чернетка', value: 'inactive' },
  { label: 'Активне — одразу публічне', value: 'active' },
]
const propertyOptions = [
  { label: 'Комунальне', value: 'communal' },
  { label: 'Муніципальне', value: 'municipal' },
  { label: 'Приватне', value: 'private' },
  { label: 'Кооперативне', value: 'cooperative' },
]
const offeringKindOptions = [
  { label: 'Продукція', value: 'product' },
  { label: 'Послуга', value: 'service' },
]
const offeringStatusOptions = [
  { label: 'Активна', value: 'active' },
  { label: 'Неактивна', value: 'inactive' },
]
const sectorOptions = computed(() =>
  (initialData.value?.sectors ?? [])
    .filter((sector) => sector.isActive || sector.id === draft.value.sectorId)
    .map((sector) => ({
      label: sector.isActive ? sector.title : `${sector.title} · неактивна`,
      value: sector.id,
    })),
)
const ownershipOptions = computed(() =>
  (initialData.value?.ownershipTypes ?? [])
    .filter(
      (ownership) =>
        ownership.isActive || ownership.id === draft.value.ownershipTypeId,
    )
    .map((ownership) => ({
      label: ownership.isActive
        ? ownership.title
        : `${ownership.title} · неактивна`,
      value: ownership.id,
    })),
)
const territorialUnitOptions = computed(() => {
  const selectedId = draft.value.address.territorialUnitId
  const options = (initialData.value?.geography.territorialUnits ?? []).map(
    (unit) => ({
      label: unit.kind ? `${unit.label} · ${unit.kind}` : unit.label,
      value: unit.id,
    }),
  )
  if (selectedId && !options.some((option) => option.value === selectedId)) {
    return [
      { label: 'Поточний населений пункт недоступний', value: selectedId },
      ...options,
    ]
  }
  return options
})

if (isCreating) {
  draft.value.sectorId = sectorOptions.value[0]?.value ?? ''
  draft.value.ownershipTypeId = ownershipOptions.value[0]?.value ?? ''
}

function splitLines(value: string): string[] {
  return value
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
}

function nullableText(value: unknown): string | null {
  const text = String(value ?? '').trim()
  return text || null
}

function nullableCount(value: unknown): number | null {
  if (value === '' || value === null || value === undefined) {
    return null
  }
  const count = Number(value)
  return Number.isInteger(count) ? count : null
}

function selectAddressSuggestion(suggestion: GeocodingSuggestion): void {
  draft.value.address.locality = suggestion.locality ?? ''
  draft.value.address.street = suggestion.street ?? ''
  draft.value.address.building = suggestion.building ?? ''
  draft.value.address.postcode = suggestion.postcode
  draft.value.address.latitude = suggestion.latitude
  draft.value.address.longitude = suggestion.longitude
}

function setStringField(
  field: 'sectorId' | 'ownershipTypeId',
  value: unknown,
): void {
  draft.value[field] = String(value ?? '')
}

function setCreateStatus(value: unknown): void {
  if (value === 'active' || value === 'inactive') {
    createStatus.value = value
  }
}

function addScheduleEntry(): void {
  draft.value.schedule.push({
    label: '',
    workingHours: '',
    breakHours: null,
    sortOrder: (draft.value.schedule.length + 1) * 10,
  })
}

function removeScheduleEntry(index: number): void {
  draft.value.schedule.splice(index, 1)
  draft.value.schedule.forEach((entry, entryIndex) => {
    entry.sortOrder = (entryIndex + 1) * 10
  })
}

function setScheduleBreak(index: number, value: unknown): void {
  const entry = draft.value.schedule[index]
  if (entry) {
    entry.breakHours = nullableText(value)
  }
}

function addOffering(): void {
  draft.value.offerings.push({
    kind: 'service',
    status: 'active',
    title: '',
    description: null,
    sortOrder: (draft.value.offerings.length + 1) * 10,
  })
}

function removeOffering(index: number): void {
  draft.value.offerings.splice(index, 1)
  draft.value.offerings.forEach((offering, offeringIndex) => {
    offering.sortOrder = (offeringIndex + 1) * 10
  })
}

function setOfferingKind(index: number, value: unknown): void {
  const offering = draft.value.offerings[index]
  if (offering && (value === 'product' || value === 'service')) {
    offering.kind = value
  }
}

function setOfferingStatus(index: number, value: unknown): void {
  const offering = draft.value.offerings[index]
  if (offering && (value === 'active' || value === 'inactive')) {
    offering.status = value
  }
}

function setOfferingDescription(index: number, value: unknown): void {
  const offering = draft.value.offerings[index]
  if (offering) {
    offering.description = nullableText(value)
  }
}

function syncFormFields(): void {
  draft.value.phones = splitLines(phonesText.value)
  draft.value.emails = splitLines(emailsText.value)
  draft.value.schedule.forEach((entry, index) => {
    entry.sortOrder = (index + 1) * 10
  })
  draft.value.offerings.forEach((offering, index) => {
    offering.sortOrder = (index + 1) * 10
  })
  draft.value.gallery.forEach((asset, index) => {
    asset.sortOrder = (index + 1) * 10
  })
  draft.value.attachments.forEach((asset, index) => {
    asset.sortOrder = (index + 1) * 10
  })
}

function snapshot(): string {
  return JSON.stringify({
    draft: draft.value,
    createStatus: createStatus.value,
    phonesText: phonesText.value,
    emailsText: emailsText.value,
  })
}

const savedSnapshot = ref(snapshot())
const hasChanges = computed(() => snapshot() !== savedSnapshot.value)

async function save(): Promise<void> {
  validationMessages.value = []
  saveError.value = ''
  if (isArchived) {
    return
  }
  syncFormFields()
  const parsed = enterpriseWriteSchema.safeParse(draft.value)
  if (!parsed.success) {
    validationMessages.value = parsed.error.issues.map((issue) => {
      const path = issue.path.length > 0 ? `${issue.path.join('.')}: ` : ''
      return `${path}${issue.message}`
    })
    return
  }

  saving.value = true
  try {
    const saved = isCreating
      ? await client.admin.create({
          status: createStatus.value,
          enterprise: parsed.data,
        })
      : await client.admin.update({
          id: enterpriseId,
          enterprise: parsed.data,
        })
    draft.value = enterpriseDetailToWrite(saved)
    savedSnapshot.value = snapshot()
    await navigateTo('/enterprises')
  } catch {
    saveError.value =
      'Не вдалося зберегти підприємство. Перевірте slug, довідники, ЄДРПОУ та координати.'
  } finally {
    saving.value = false
  }
}

function shouldLeave(): boolean {
  return (
    !hasChanges.value ||
    globalThis.confirm('Є незбережені зміни. Залишити форму без збереження?')
  )
}

function beforeUnload(event: BeforeUnloadEvent): void {
  if (hasChanges.value) {
    event.preventDefault()
  }
}

onBeforeRouteLeave(() => shouldLeave())
onMounted(() => globalThis.addEventListener('beforeunload', beforeUnload))
onBeforeUnmount(() =>
  globalThis.removeEventListener('beforeunload', beforeUnload),
)
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy enterprise-form">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">{{ enterprisesRegistryFeatureDefinition.label }}</p>
        <h1 class="dv-page-header__title">{{ isCreating ? 'Нове підприємство' : 'Редагування' }}</h1>
        <span class="dv-page-header__lead">
          Відомості, адреса, контакти, пропозиції, медіа та документи.
        </span>
      </div>
      <UButton to="/enterprises" color="neutral" variant="ghost" leading-icon="i-lucide-arrow-left">
        До списку
      </UButton>
    </header>

    <UAlert
      v-if="loadError || !initialData"
      color="error"
      variant="subtle"
      title="Форму не завантажено"
      description="Не вдалося отримати підприємство або довідники."
    />
    <UAlert
      v-else-if="isArchived"
      color="neutral"
      variant="subtle"
      title="Архівний запис"
      description="Архівні підприємства доступні для перегляду, але не редагуються."
    />

    <form
      v-if="initialData"
      class="enterprise-form__body"
      @submit.prevent="save"
    >
      <fieldset :disabled="isArchived">
        <section>
          <div class="section-heading">
            <span>01</span>
            <div>
              <h2>Ідентичність і класифікація</h2>
              <p>
                Галузь і форма власності керуються громадою. Тип майна є
                окремою фіксованою класифікацією.
              </p>
            </div>
          </div>
          <div class="section-fields">
            <UFormField label="Назва" required class="span-two">
              <UInput v-model="draft.title" maxlength="300" />
            </UFormField>
            <UFormField
              label="Slug"
              hint="Стабільна публічна адреса"
              required
            >
              <UInput v-model="draft.slug" maxlength="120" />
            </UFormField>
            <UFormField v-if="isCreating" label="Початковий стан" required>
              <USelect
                :model-value="createStatus"
                :items="statusOptions"
                value-key="value"
                @update:model-value="setCreateStatus"
              />
            </UFormField>
            <UFormField label="Галузь" required>
              <USelect
                :model-value="draft.sectorId"
                :items="sectorOptions"
                value-key="value"
                @update:model-value="setStringField('sectorId', $event)"
              />
            </UFormField>
            <UFormField label="Форма власності громади" required>
              <USelect
                :model-value="draft.ownershipTypeId"
                :items="ownershipOptions"
                value-key="value"
                @update:model-value="
                  setStringField('ownershipTypeId', $event)
                "
              />
            </UFormField>
            <UFormField label="Класифікація майна" required>
              <USelect
                v-model="draft.propertyType"
                :items="propertyOptions"
                value-key="value"
              />
            </UFormField>
            <UFormField label="ЄДРПОУ" hint="8 цифр">
              <UInput
                :model-value="draft.edrpou ?? ''"
                inputmode="numeric"
                maxlength="8"
                @update:model-value="draft.edrpou = nullableText($event)"
              />
            </UFormField>
            <UFormField label="Кількість працівників">
              <UInput
                :model-value="draft.employeeCount ?? ''"
                type="number"
                min="0"
                max="10000000"
                @update:model-value="
                  draft.employeeCount = nullableCount($event)
                "
              />
            </UFormField>
            <UFormField label="Керівництво">
              <UInput
                :model-value="draft.managerName ?? ''"
                maxlength="300"
                @update:model-value="
                  draft.managerName = nullableText($event)
                "
              />
            </UFormField>
            <UFormField label="Опис" class="span-two">
              <UTextarea
                :model-value="draft.description ?? ''"
                :rows="6"
                maxlength="100000"
                @update:model-value="
                  draft.description = nullableText($event)
                "
              />
            </UFormField>
          </div>
        </section>

        <section>
          <div class="section-heading">
            <span>02</span>
            <div>
              <h2>Адреса і координати</h2>
              <p>Оберіть населений пункт і знайдіть точну адресу або введіть її вручну.</p>
            </div>
          </div>
          <div class="section-fields">
            <GeocodingAddressSearch
              class="span-two"
              :selected-label="
                draft.address.latitude !== 0 || draft.address.longitude !== 0
                  ? 'Координати адреси заповнено'
                  : null
              "
              @select="selectAddressSuggestion"
            />
            <UFormField label="Населений пункт громади" required class="span-two">
              <USelect
                v-model="draft.address.territorialUnitId"
                :items="territorialUnitOptions"
                value-key="value"
              />
            </UFormField>
            <UFormField label="Населений пункт" required>
              <UInput v-model="draft.address.locality" maxlength="200" />
            </UFormField>
            <UFormField label="Вулиця" required>
              <UInput v-model="draft.address.street" maxlength="300" />
            </UFormField>
            <UFormField label="Будинок" required>
              <UInput v-model="draft.address.building" maxlength="80" />
            </UFormField>
            <UFormField label="Поштовий індекс">
              <UInput
                :model-value="draft.address.postcode ?? ''"
                maxlength="20"
                @update:model-value="
                  draft.address.postcode = nullableText($event)
                "
              />
            </UFormField>
            <UFormField label="Широта" required>
              <UInput
                v-model.number="draft.address.latitude"
                type="number"
                min="-90"
                max="90"
                step="0.000001"
              />
            </UFormField>
            <UFormField label="Довгота" required>
              <UInput
                v-model.number="draft.address.longitude"
                type="number"
                min="-180"
                max="180"
                step="0.000001"
              />
            </UFormField>
          </div>
        </section>

        <section>
          <div class="section-heading">
            <span>03</span>
            <div>
              <h2>Контакти і графік</h2>
              <p>
                Кожен телефон і email вводиться окремим рядком. Записи графіка
                мають стабільну ідентичність під час редагування.
              </p>
            </div>
          </div>
          <div class="section-fields">
            <UFormField label="Телефони" hint="Один номер на рядок">
              <UTextarea v-model="phonesText" :rows="5" />
            </UFormField>
            <UFormField label="Email" hint="Одна адреса на рядок">
              <UTextarea v-model="emailsText" :rows="5" />
            </UFormField>
            <UFormField label="Вебсайт">
              <UInput
                :model-value="draft.website ?? ''"
                type="url"
                maxlength="2048"
                @update:model-value="draft.website = nullableText($event)"
              />
            </UFormField>
          </div>
          <div class="repeatable-heading">
            <h3>Графік роботи</h3>
            <UButton
              type="button"
              color="neutral"
              variant="soft"
              size="sm"
              @click="addScheduleEntry"
            >
              Додати рядок
            </UButton>
          </div>
          <div v-if="draft.schedule.length" class="repeatable-list">
            <article
              v-for="(entry, index) in draft.schedule"
              :key="entry.id ?? `new-schedule-${index}`"
              class="repeatable-row repeatable-row--schedule"
            >
              <span class="repeatable-row__number">
                {{ String(index + 1).padStart(2, '0') }}
              </span>
              <UFormField label="Дні або примітка" required>
                <UInput v-model="entry.label" maxlength="80" />
              </UFormField>
              <UFormField label="Робочі години" required>
                <UInput v-model="entry.workingHours" maxlength="120" />
              </UFormField>
              <UFormField label="Перерва">
                <UInput
                  :model-value="entry.breakHours ?? ''"
                  maxlength="120"
                  @update:model-value="setScheduleBreak(index, $event)"
                />
              </UFormField>
              <UButton
                type="button"
                color="error"
                variant="ghost"
                size="sm"
                @click="removeScheduleEntry(index)"
              >
                Видалити
              </UButton>
            </article>
          </div>
          <p v-else class="repeatable-empty">
            Графік не вказано. Публічна картка не показуватиме цей розділ.
          </p>
        </section>

        <section>
          <div class="section-heading">
            <span>04</span>
            <div>
              <h2>Продукція і послуги</h2>
              <p>
                Пропозиції належать підприємству й не утворюють окремого
                каталогу. Неактивні записи зберігаються лише для адміністраторів.
              </p>
            </div>
          </div>
          <div class="repeatable-heading">
            <h3>Пропозиції підприємства</h3>
            <UButton
              type="button"
              color="neutral"
              variant="soft"
              size="sm"
              @click="addOffering"
            >
              Додати пропозицію
            </UButton>
          </div>
          <div v-if="draft.offerings.length" class="repeatable-list">
            <article
              v-for="(offering, index) in draft.offerings"
              :key="offering.id ?? `new-offering-${index}`"
              class="repeatable-row repeatable-row--offering"
            >
              <span class="repeatable-row__number">
                {{ String(index + 1).padStart(2, '0') }}
              </span>
              <UFormField label="Тип" required>
                <USelect
                  :model-value="offering.kind"
                  :items="offeringKindOptions"
                  value-key="value"
                  @update:model-value="setOfferingKind(index, $event)"
                />
              </UFormField>
              <UFormField label="Стан" required>
                <USelect
                  :model-value="offering.status"
                  :items="offeringStatusOptions"
                  value-key="value"
                  @update:model-value="setOfferingStatus(index, $event)"
                />
              </UFormField>
              <UFormField label="Назва" required class="offering-title">
                <UInput v-model="offering.title" maxlength="300" />
              </UFormField>
              <UFormField label="Опис" class="offering-description">
                <UTextarea
                  :model-value="offering.description ?? ''"
                  :rows="3"
                  maxlength="20000"
                  @update:model-value="
                    setOfferingDescription(index, $event)
                  "
                />
              </UFormField>
              <UButton
                type="button"
                color="error"
                variant="ghost"
                size="sm"
                @click="removeOffering(index)"
              >
                Видалити
              </UButton>
            </article>
          </div>
          <p v-else class="repeatable-empty">
            Продукцію та послуги ще не додано.
          </p>
        </section>

        <section>
          <div class="section-heading">
            <span>05</span>
            <div>
              <h2>Фото, файли та документи</h2>
              <p>
                Зображення й вкладення зберігаються в об’єктному сховищі.
                Документи залишаються у своєму модулі та вибираються тут без
                копіювання даних.
              </p>
            </div>
          </div>
          <EnterpriseMaterialsEditor
            v-model="draft"
            :initial-enterprise="original"
          />
        </section>
      </fieldset>

      <UAlert
        v-if="validationMessages.length"
        color="warning"
        variant="subtle"
        title="Перевірте поля"
      >
        <template #description>
          <ul>
            <li
              v-for="message in validationMessages"
              :key="message"
            >
              {{ message }}
            </li>
          </ul>
        </template>
      </UAlert>
      <UAlert
        v-if="saveError"
        color="error"
        variant="subtle"
        title="Підприємство не збережено"
        :description="saveError"
      />

      <footer class="dv-actions enterprise-form__actions">
        <span v-if="hasChanges">Є незбережені зміни</span>
        <span v-else>Зміни збережено</span>
        <div>
          <UButton to="/enterprises" color="neutral" variant="ghost">
            Скасувати
          </UButton>
          <UButton
            v-if="!isArchived"
            type="submit"
            :loading="saving"
          >
            {{ isCreating ? 'Створити підприємство' : 'Зберегти зміни' }}
          </UButton>
        </div>
      </footer>
    </form>
  </main>
</template>

<style scoped>


.enterprise-form__body {
  display: grid;
  gap: var(--dv-space-4);
}

.enterprise-form__body fieldset {
  display: contents;
  min-width: 0;
  padding: 0;
  border: 0;
}

.enterprise-form__body section {
  padding: clamp(24px, 4vw, 40px);
  background: var(--ui-bg);
  border: var(--dv-border-width) solid var(--ui-border);
  border-radius: var(--ui-radius);
}

.section-heading {
  display: grid;
  grid-template-columns: 42px minmax(0, 1fr);
  gap: var(--dv-space-4);
  margin-bottom: var(--dv-space-6);
}

.section-heading > span {
  color: var(--ui-primary);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
}

.section-heading h2,
.section-heading p {
  margin: 0;
}

.section-heading h2 {
  font-size: 1.35rem;
}

.section-heading p {
  max-width: 690px;
  margin-top: var(--dv-space-2);
  color: var(--ui-text-muted);
  line-height: var(--dv-leading-normal);
}

.section-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--dv-space-5);
}

.span-two {
  grid-column: 1 / -1;
}

.repeatable-heading {
  display: flex;
  gap: var(--dv-space-4);
  align-items: center;
  justify-content: space-between;
  margin-top: var(--dv-space-6);
  padding-top: var(--dv-space-6);
  border-top: var(--dv-border-width) solid var(--ui-border);
}

.repeatable-heading h3 {
  margin: 0;
  font-size: var(--dv-text-md);
}

.repeatable-list {
  display: grid;
  gap: var(--dv-space-3);
  margin-top: var(--dv-space-4);
}

.repeatable-row {
  display: grid;
  gap: var(--dv-space-3);
  align-items: end;
  padding: var(--dv-space-4);
  background: var(--ui-bg-muted);
  border: var(--dv-border-width) solid var(--ui-border);
  border-radius: var(--ui-radius);
}

.repeatable-row--schedule {
  grid-template-columns: 28px 1.2fr 1fr 1fr auto;
}

.repeatable-row--offering {
  grid-template-columns: 28px 150px 150px minmax(220px, 1fr) auto;
}

.repeatable-row__number {
  align-self: center;
  color: var(--ui-text-muted);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
}

.offering-description {
  grid-column: 2 / -2;
}

.repeatable-empty {
  margin: var(--dv-space-4) 0 0;
  padding: var(--dv-space-4);
  color: var(--ui-text-muted);
  background: var(--ui-bg-muted);
  border: 1px dashed var(--ui-border);
  border-radius: var(--ui-radius);
}

.enterprise-form__actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--dv-space-5) 0;
}

.enterprise-form__actions > span {
  color: var(--ui-text-muted);
  font-size: var(--dv-text-xs);
}

.enterprise-form__actions > div {
  display: flex;
  gap: var(--dv-space-2);
}

@media (max-width: 720px) {




  .section-fields {
    grid-template-columns: 1fr;
  }

  .span-two {
    grid-column: auto;
  }

  .repeatable-row--schedule,
  .repeatable-row--offering {
    grid-template-columns: 28px minmax(0, 1fr);
  }

  .repeatable-row > :not(.repeatable-row__number) {
    grid-column: 2;
  }

  .offering-description {
    grid-column: 2;
  }

  .enterprise-form__actions {
    display: block;
  }

  .enterprise-form__actions > div {
    margin-top: var(--dv-space-3);
  }
}
</style>
