<script setup lang="ts">
import { useUnsavedChangesRegistry } from '@dosvit/admin-forms/unsaved-changes'
import type { PlatformMunicipalityAdministrationDetail } from '@dosvit/contracts/platform'
import { ORPCError } from '@orpc/client'
import { createError, useAsyncData, useHead } from 'nuxt/app'
import { computed, reactive, ref } from 'vue'

import { usePlatformClient } from '@/platform/platform-client'

defineOptions({ name: 'PlatformMunicipalityRegistryPage' })

function isPlatformAuthorizationError(error: unknown): boolean {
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

const client = usePlatformClient()
const query = ref('')
const selectedId = ref<string | null>(null)
const detail = ref<PlatformMunicipalityAdministrationDetail | null>(null)
const activeAction = ref('')
const notice = ref('')
const actionError = ref('')

const {
  data: registry,
  error: registryError,
  pending: registryPending,
  refresh: refreshRegistry,
} = await useAsyncData('platform-administration:list', () =>
  client.administration.list({ query: query.value, page: 1, pageSize: 50 }),
)
const { data: referenceData, error: referenceError } = await useAsyncData(
  'platform-administration:reference-data',
  () => client.administration.referenceData({}),
)

if (!registry.value || !referenceData.value) {
  const authorizationError = [registryError.value, referenceError.value].some(
    isPlatformAuthorizationError,
  )
  throw createError({
    statusCode: authorizationError ? 403 : 503,
    message: authorizationError
      ? 'Недостатньо прав для керування реєстром громад'
      : 'Реєстр громад тимчасово недоступний',
    cause: registryError.value ?? referenceError.value,
  })
}

const createMunicipalityDefaults = {
  key: '',
  name: '',
  shortName: '',
  regionName: '',
  timezone: 'Europe/Kyiv',
  theme: 'sirius',
  defaultFeatureKey: 'landing',
  organizationId: '',
  menuEnabled: true,
  isTest: false,
  primaryHostname: '',
  clusterKey: 'primary',
  databaseName: '',
  databaseOwner: '',
  databaseRole: '',
  metaTitle: '',
  metaDescription: '',
  logoObjectId: '',
  shareImageObjectId: '',
  regionId: '',
}
const createDraft = reactive({ ...createMunicipalityDefaults })

const registryDraft = reactive({
  key: '',
  name: '',
  shortName: '',
  regionName: '',
  timezone: '',
  theme: '',
  defaultFeatureKey: '',
  organizationId: '',
  menuEnabled: true,
  isTest: false,
})
const domainsDraft = ref('')
const brandingDraft = reactive({
  metaTitle: '',
  metaDescription: '',
  logoObjectId: '',
  shareImageObjectId: '',
})
const databaseRegistrationDraft = reactive({
  clusterKey: '',
  databaseName: '',
  databaseOwner: '',
  databaseRole: '',
})
const geographyDraft = reactive({ regionId: '', administrativeCenterId: '' })
const unitDraft = reactive({
  id: '' as string,
  districtId: '',
  settlementTypeId: '',
  name: '',
  legacySlug: '',
  areaSquareKilometers: '' as string | number,
  population: '' as string | number,
})
const unsaved = useUnsavedChangesRegistry()
const detailDrafts = {
  registry: unsaved.register('platform-registry', registryDraft),
  domains: unsaved.register('platform-domains', domainsDraft),
  branding: unsaved.register('platform-branding', brandingDraft),
  database: unsaved.register(
    'platform-database-registration',
    databaseRegistrationDraft,
  ),
  geography: unsaved.register('platform-geography', geographyDraft),
  unit: unsaved.register('platform-unit', unitDraft),
}
unsaved.register('platform-create', createDraft)

const availableDistricts = computed(() =>
  (referenceData.value?.districts ?? []).filter(
    (district) =>
      !geographyDraft.regionId || district.regionId === geographyDraft.regionId,
  ),
)

const clearFeedback = (): void => {
  notice.value = ''
  actionError.value = ''
}

const syncDetail = (
  value: PlatformMunicipalityAdministrationDetail,
  options: { readonly force?: boolean; readonly savedDraft?: string } = {},
): void => {
  const shouldHydrate = (key: keyof typeof detailDrafts): boolean =>
    options.force === true ||
    options.savedDraft === `platform-${key}` ||
    !detailDrafts[key].hasChanges.value
  detail.value = value
  selectedId.value = value.municipality.id
  if (shouldHydrate('registry')) {
    Object.assign(registryDraft, {
      key: value.municipality.key,
      name: value.municipality.name,
      shortName: value.municipality.shortName,
      regionName: value.municipality.regionName,
      timezone: value.municipality.timezone,
      theme: value.municipality.theme,
      defaultFeatureKey: value.municipality.defaultFeatureKey,
      organizationId: value.municipality.organizationId ?? '',
      menuEnabled: value.municipality.menuEnabled,
      isTest: value.municipality.isTest,
    })
    unsaved.markSaved('platform-registry')
  }
  if (shouldHydrate('domains')) {
    domainsDraft.value = [...value.domains]
      .sort((left, right) => Number(right.isPrimary) - Number(left.isPrimary))
      .map((domain) => domain.hostname)
      .join('\n')
    unsaved.markSaved('platform-domains')
  }
  if (shouldHydrate('branding')) {
    Object.assign(brandingDraft, {
      metaTitle: value.branding.metaTitle ?? '',
      metaDescription: value.branding.metaDescription ?? '',
      logoObjectId: value.branding.logoObjectId ?? '',
      shareImageObjectId: value.branding.shareImageObjectId ?? '',
    })
    unsaved.markSaved('platform-branding')
  }
  if (shouldHydrate('database')) {
    Object.assign(databaseRegistrationDraft, {
      clusterKey: value.database?.clusterKey ?? '',
      databaseName: value.database?.databaseName ?? '',
      databaseOwner: value.database?.databaseOwner ?? '',
      databaseRole: value.database?.databaseRole ?? '',
    })
    unsaved.markSaved('platform-database-registration')
  }
  if (shouldHydrate('geography')) {
    Object.assign(geographyDraft, {
      regionId: value.geography.regionId ?? '',
      administrativeCenterId: value.geography.administrativeCenterId ?? '',
    })
    unsaved.markSaved('platform-geography')
  }
  if (shouldHydrate('unit')) {
    resetUnitDraft()
  }
}

const runAction = async (
  key: string,
  success: string,
  action: () => Promise<PlatformMunicipalityAdministrationDetail>,
  savedDraft?: string,
  selectResult = true,
): Promise<void> => {
  activeAction.value = key
  clearFeedback()
  try {
    const result = await action()
    if (selectResult) {
      syncDetail(result, { savedDraft })
    }
    if (savedDraft === 'platform-create') {
      Object.assign(createDraft, createMunicipalityDefaults)
      unsaved.markSaved(savedDraft)
    }
    await refreshRegistry()
    notice.value = success
  } catch {
    actionError.value =
      'Зміни не збережено. Перевірте унікальність, довідники та актуальність запису, потім повторіть.'
  } finally {
    activeAction.value = ''
  }
}

const search = (): void => {
  void refreshRegistry()
}

const selectMunicipality = async (municipalityId: string): Promise<void> => {
  if (municipalityId === selectedId.value || !unsaved.canDiscard()) return
  activeAction.value = `load:${municipalityId}`
  clearFeedback()
  try {
    syncDetail(await client.administration.get({ municipalityId }), {
      force: true,
    })
  } catch {
    actionError.value = 'Не вдалося завантажити запис громади.'
  } finally {
    activeAction.value = ''
  }
}

const createMunicipality = async (): Promise<void> => {
  await runAction(
    'create',
    'Чернетку громади створено у стані provisioning.',
    () =>
      client.administration.create({
        key: createDraft.key,
        name: createDraft.name,
        shortName: createDraft.shortName,
        regionName: createDraft.regionName,
        timezone: createDraft.timezone,
        theme: createDraft.theme,
        defaultFeatureKey: createDraft.defaultFeatureKey,
        organizationId: createDraft.organizationId.trim() || null,
        menuEnabled: createDraft.menuEnabled,
        isTest: createDraft.isTest,
        primaryHostname: createDraft.primaryHostname,
        database: {
          clusterKey: createDraft.clusterKey,
          databaseName: createDraft.databaseName,
          databaseOwner: createDraft.databaseOwner,
          databaseRole: createDraft.databaseRole,
        },
        branding: {
          metaTitle: createDraft.metaTitle.trim() || null,
          metaDescription: createDraft.metaDescription.trim() || null,
          logoObjectId: createDraft.logoObjectId.trim() || null,
          shareImageObjectId: createDraft.shareImageObjectId.trim() || null,
        },
        regionId: createDraft.regionId || null,
      }),
    'platform-create',
    false,
  )
}

const saveRegistry = async (): Promise<void> => {
  const selected = detail.value
  if (!selected) return
  await runAction(
    'registry',
    'Основні налаштування громади збережено.',
    () =>
      client.administration.update({
        municipalityId: selected.municipality.id,
        expectedUpdatedAt: selected.municipality.updatedAt,
        ...registryDraft,
        organizationId: registryDraft.organizationId.trim() || null,
      }),
    'platform-registry',
  )
}

const registerDatabase = async (): Promise<void> => {
  const selected = detail.value
  if (!selected || selected.database) return
  await runAction(
    'database-registration',
    'Цільову базу даних зареєстровано у стані provisioning.',
    async () =>
      (
        await client.administration.registerDatabase({
          municipalityId: selected.municipality.id,
          database: { ...databaseRegistrationDraft },
        })
      ).municipality,
    'platform-database',
  )
}

const saveDomains = async (): Promise<void> => {
  const selected = detail.value
  if (!selected) return
  const hostnames = domainsDraft.value
    .split(/\r?\n/u)
    .map((hostname) => hostname.trim().toLowerCase())
    .filter(Boolean)
  await runAction(
    'domains',
    'Домени громади збережено.',
    () =>
      client.administration.updateDomains({
        municipalityId: selected.municipality.id,
        expectedUpdatedAt: selected.municipality.updatedAt,
        domains: hostnames.map((hostname, index) => ({
          hostname,
          isPrimary: index === 0,
        })),
      }),
    'platform-domains',
  )
}

const saveBranding = async (): Promise<void> => {
  const selected = detail.value
  if (!selected) return
  await runAction(
    'branding',
    'Метадані брендингу збережено.',
    () =>
      client.administration.updateBranding({
        municipalityId: selected.municipality.id,
        expectedUpdatedAt: selected.municipality.updatedAt,
        branding: {
          metaTitle: brandingDraft.metaTitle.trim() || null,
          metaDescription: brandingDraft.metaDescription.trim() || null,
          logoObjectId: brandingDraft.logoObjectId.trim() || null,
          shareImageObjectId: brandingDraft.shareImageObjectId.trim() || null,
        },
      }),
    'platform-branding',
  )
}

const saveGeography = async (): Promise<void> => {
  const selected = detail.value
  if (!selected) return
  await runAction(
    'geography',
    'Прив’язку географії збережено.',
    () =>
      client.administration.updateGeography({
        municipalityId: selected.municipality.id,
        expectedUpdatedAt: selected.municipality.updatedAt,
        regionId: geographyDraft.regionId || null,
        administrativeCenterId: geographyDraft.administrativeCenterId || null,
      }),
    'platform-geography',
  )
}

function resetUnitDraft(): void {
  Object.assign(unitDraft, {
    id: '',
    districtId: '',
    settlementTypeId: '',
    name: '',
    legacySlug: '',
    areaSquareKilometers: '',
    population: '',
  })
  unsaved.markSaved('platform-unit')
}

const editUnit = (
  unit: PlatformMunicipalityAdministrationDetail['territorialUnits'][number],
): void => {
  if (!unsaved.canDiscard('platform-unit')) return
  Object.assign(unitDraft, {
    id: unit.id,
    districtId: unit.districtId,
    settlementTypeId: unit.settlementTypeId,
    name: unit.name,
    legacySlug: unit.legacySlug,
    areaSquareKilometers: unit.areaSquareKilometers ?? '',
    population: unit.population ?? '',
  })
  unsaved.markSaved('platform-unit')
}

const saveUnit = async (): Promise<void> => {
  const selected = detail.value
  if (!selected) return
  await runAction(
    'unit',
    'Населений пункт збережено.',
    () =>
      client.administration.upsertTerritorialUnit({
        municipalityId: selected.municipality.id,
        expectedUpdatedAt: selected.municipality.updatedAt,
        id: unitDraft.id || null,
        districtId: unitDraft.districtId,
        settlementTypeId: unitDraft.settlementTypeId,
        name: unitDraft.name,
        legacySlug: unitDraft.legacySlug,
        areaSquareKilometers:
          unitDraft.areaSquareKilometers === ''
            ? null
            : Number(unitDraft.areaSquareKilometers),
        population:
          unitDraft.population === '' ? null : Number(unitDraft.population),
      }),
    'platform-unit',
  )
}

const removeUnit = async (territorialUnitId: string): Promise<void> => {
  const selected = detail.value
  if (!selected) return
  if (!window.confirm('Видалити цей населений пункт з реєстру громади?')) return
  await runAction('remove-unit', 'Населений пункт видалено.', () =>
    client.administration.removeTerritorialUnit({
      municipalityId: selected.municipality.id,
      expectedUpdatedAt: selected.municipality.updatedAt,
      territorialUnitId,
    }),
  )
}

useHead({ title: 'Реєстр громад · DOSVIT' })
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy platform-admin-page">
    <header class="dv-page-header platform-admin-heading">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">Platform operator</p>
        <h1 class="dv-page-header__title">Реєстр громад</h1>
        <span class="dv-page-header__lead">
          Глобальні маршрути, брендинг і географія. Дані мешканців та модулів
          через цю сторінку не відкриваються.
        </span>
      </div>
      <UBadge color="warning" variant="subtle">platform:operate</UBadge>
    </header>

    <UAlert
      v-if="registryError || referenceError"
      color="error"
      variant="subtle"
      title="Платформний реєстр недоступний"
      description="Потрібен організаційний токен поточної громади з окремим дозволом platform:operate."
    />
    <UAlert
      v-if="notice || actionError"
      :color="actionError ? 'error' : 'success'"
      variant="subtle"
      :title="actionError || notice"
    />

    <section class="platform-admin-layout">
      <aside class="registry-panel">
        <form class="registry-search" @submit.prevent="search">
          <input v-model="query" placeholder="Назва, ключ або домен" maxlength="200" />
          <UButton type="submit" variant="solid">Знайти</UButton>
        </form>
        <p v-if="registryPending">Завантаження…</p>
        <button
          v-for="item in registry?.items ?? []"
          :key="item.id"
          type="button"
          class="registry-item"
          :data-selected="selectedId === item.id"
          @click="selectMunicipality(item.id)"
        >
          <strong>{{ item.shortName }}</strong>
          <span>{{ item.primaryHostname ?? 'Домен не призначено' }}</span>
          <small>{{ item.databaseStatus }} · {{ item.regionName }}</small>
        </button>
      </aside>

      <div class="registry-workspace">
        <details class="registry-section create-section" :open="!detail">
          <summary>Створити чернетку громади</summary>
          <form class="form-grid" @submit.prevent="createMunicipality">
            <label><span>Ключ</span><input v-model="createDraft.key" required pattern="[a-z][a-z0-9-]*" /></label>
            <label><span>Повна назва</span><input v-model="createDraft.name" required /></label>
            <label><span>Коротка назва</span><input v-model="createDraft.shortName" required /></label>
            <label><span>Текстова назва області</span><input v-model="createDraft.regionName" required /></label>
            <label><span>Основний домен</span><input v-model="createDraft.primaryHostname" required /></label>
            <label><span>Logto organization ID</span><input v-model="createDraft.organizationId" /></label>
            <label><span>Часовий пояс</span><input v-model="createDraft.timezone" required /></label>
            <label><span>Тема</span><input v-model="createDraft.theme" required /></label>
            <label><span>Початковий модуль</span><input v-model="createDraft.defaultFeatureKey" required /></label>
            <label><span>Кластер БД</span><input v-model="createDraft.clusterKey" required /></label>
            <label><span>Назва БД</span><input v-model="createDraft.databaseName" required pattern="[a-z][a-z0-9_]*" /></label>
            <label><span>Власник БД</span><input v-model="createDraft.databaseOwner" required pattern="[a-z][a-z0-9_]*" /></label>
            <label><span>Роль застосунку БД</span><input v-model="createDraft.databaseRole" required pattern="[a-z][a-z0-9_]*" /></label>
            <label><span>Регіон довідника</span><select v-model="createDraft.regionId"><option value="">Без прив’язки</option><option v-for="region in referenceData?.regions ?? []" :key="region.id" :value="region.id">{{ region.name }}</option></select></label>
            <label class="span-two"><span>Meta title</span><input v-model="createDraft.metaTitle" /></label>
            <label class="span-two"><span>Meta description</span><textarea v-model="createDraft.metaDescription" rows="2" /></label>
            <label class="check"><input v-model="createDraft.menuEnabled" type="checkbox" /> <span>Меню увімкнено</span></label>
            <label class="check"><input v-model="createDraft.isTest" type="checkbox" /> <span>Тестова громада</span></label>
            <div class="span-two provisioning-note">
              Створюється лише реєстрова чернетка зі статусом <b>provisioning</b>.
              Фізичну БД, міграції та перехід у ready виконує окрема операторська команда.
            </div>
            <UButton class="span-two" type="submit" :loading="activeAction === 'create'">Створити чернетку</UButton>
          </form>
        </details>

        <template v-if="detail">
          <header class="selected-heading">
            <div><p>{{ detail.municipality.key }}</p><h2>{{ detail.municipality.name }}</h2></div>
            <UBadge :color="detail.database?.status === 'ready' ? 'success' : 'warning'" variant="solid">{{ detail.database?.status ?? 'missing' }}</UBadge>
          </header>

          <details v-if="!detail.database" class="registry-section create-section" open>
            <summary>Зареєструвати цільову базу даних</summary>
            <form class="form-grid" @submit.prevent="registerDatabase">
              <label><span>Кластер БД</span><input v-model="databaseRegistrationDraft.clusterKey" required pattern="[A-Za-z0-9][A-Za-z0-9._-]*" /></label>
              <label><span>Назва БД</span><input v-model="databaseRegistrationDraft.databaseName" required pattern="[a-z][a-z0-9_]*" /></label>
              <label><span>Власник БД</span><input v-model="databaseRegistrationDraft.databaseOwner" required pattern="[a-z][a-z0-9_]*" /></label>
              <label><span>Роль застосунку БД</span><input v-model="databaseRegistrationDraft.databaseRole" required pattern="[a-z][a-z0-9_]*" /></label>
              <div class="span-two provisioning-note">
                Реєстрація лише фіксує явний маршрут і аудит. Фізичну БД, ролі,
                міграції, перевірку ізоляції та перехід у ready виконує окрема
                операторська команда.
              </div>
              <UButton class="span-two" type="submit" :loading="activeAction === 'database-registration'">Зареєструвати маршрут БД</UButton>
            </form>
          </details>

          <details class="registry-section" open>
            <summary>Основний реєстр</summary>
            <form class="form-grid" @submit.prevent="saveRegistry">
              <label><span>Ключ</span><input v-model="registryDraft.key" required /></label>
              <label><span>Повна назва</span><input v-model="registryDraft.name" required /></label>
              <label><span>Коротка назва</span><input v-model="registryDraft.shortName" required /></label>
              <label><span>Назва області</span><input v-model="registryDraft.regionName" required /></label>
              <label><span>Часовий пояс</span><input v-model="registryDraft.timezone" required /></label>
              <label><span>Тема</span><input v-model="registryDraft.theme" required /></label>
              <label><span>Початковий модуль</span><input v-model="registryDraft.defaultFeatureKey" required /></label>
              <label><span>Logto organization ID</span><input v-model="registryDraft.organizationId" /></label>
              <label class="check"><input v-model="registryDraft.menuEnabled" type="checkbox" /> <span>Меню увімкнено</span></label>
              <label class="check"><input v-model="registryDraft.isTest" type="checkbox" /> <span>Тестова громада</span></label>
              <UButton class="span-two" type="submit" :loading="activeAction === 'registry'">Зберегти реєстр</UButton>
            </form>
          </details>

          <details class="registry-section">
            <summary>Домени</summary>
            <form @submit.prevent="saveDomains">
              <label><span>Один домен у рядку; перший є основним</span><textarea v-model="domainsDraft" rows="5" required /></label>
              <UButton type="submit" :loading="activeAction === 'domains'">Зберегти домени</UButton>
            </form>
          </details>

          <details class="registry-section">
            <summary>Брендинг</summary>
            <form class="form-grid" @submit.prevent="saveBranding">
              <label class="span-two"><span>Meta title</span><input v-model="brandingDraft.metaTitle" /></label>
              <label class="span-two"><span>Meta description</span><textarea v-model="brandingDraft.metaDescription" rows="3" /></label>
              <label><span>Logo object UUID</span><input v-model="brandingDraft.logoObjectId" /></label>
              <label><span>Share image object UUID</span><input v-model="brandingDraft.shareImageObjectId" /></label>
              <UButton class="span-two" type="submit" :loading="activeAction === 'branding'">Зберегти брендинг</UButton>
            </form>
          </details>

          <details class="registry-section">
            <summary>Географія та населені пункти</summary>
            <form class="form-grid" @submit.prevent="saveGeography">
              <label><span>Регіон</span><select v-model="geographyDraft.regionId"><option value="">Без прив’язки</option><option v-for="region in referenceData?.regions ?? []" :key="region.id" :value="region.id">{{ region.name }}</option></select></label>
              <label><span>Адміністративний центр</span><select v-model="geographyDraft.administrativeCenterId" :disabled="!geographyDraft.regionId"><option value="">Не визначено</option><option v-for="unit in detail.territorialUnits" :key="unit.id" :value="unit.id">{{ unit.name }}</option></select></label>
              <UButton class="span-two" type="submit" :loading="activeAction === 'geography'">Зберегти прив’язку</UButton>
            </form>

            <div class="unit-list">
              <article v-for="unit in detail.territorialUnits" :key="unit.id">
                <div><strong>{{ unit.name }}</strong><small>{{ unit.legacySlug }}<template v-if="unit.isAdministrativeCenter"> · адміністративний центр</template></small></div>
                <div><UButton size="xs" variant="soft" @click="editUnit(unit)">Редагувати</UButton><UButton size="xs" color="error" variant="soft" @click="removeUnit(unit.id)">Видалити</UButton></div>
              </article>
            </div>

            <form class="form-grid unit-form" @submit.prevent="saveUnit">
              <h3 class="span-two">{{ unitDraft.id ? 'Редагувати населений пункт' : 'Додати населений пункт' }}</h3>
              <label><span>Район</span><select v-model="unitDraft.districtId" required><option value="" disabled>Оберіть</option><option v-for="district in availableDistricts" :key="district.id" :value="district.id">{{ district.name }}</option></select></label>
              <label><span>Тип поселення</span><select v-model="unitDraft.settlementTypeId" required><option value="" disabled>Оберіть</option><option v-for="type in referenceData?.settlementTypes ?? []" :key="type.id" :value="type.id">{{ type.name }}</option></select></label>
              <label><span>Назва</span><input v-model="unitDraft.name" required /></label>
              <label><span>Legacy slug</span><input v-model="unitDraft.legacySlug" required /></label>
              <label><span>Площа, км²</span><input v-model="unitDraft.areaSquareKilometers" type="number" min="0" step="any" /></label>
              <label><span>Населення</span><input v-model="unitDraft.population" type="number" min="0" step="1" /></label>
              <div class="span-two form-actions"><UButton type="submit" :loading="activeAction === 'unit'">Зберегти пункт</UButton><UButton v-if="unitDraft.id" type="button" color="neutral" variant="ghost" @click="resetUnitDraft">Скасувати</UButton></div>
            </form>
          </details>
        </template>
      </div>
    </section>
  </main>
</template>

<style scoped>
.platform-admin-heading,.selected-heading { display: flex; gap: var(--dv-space-8); align-items: start; justify-content: space-between; }
.platform-admin-heading { padding-bottom: var(--dv-space-6); border-bottom: var(--dv-border-width) solid var(--dv-border); }
.platform-admin-heading p,.selected-heading p { margin: 0; color: var(--dv-accent); font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); letter-spacing: var(--dv-tracking-caps); text-transform: uppercase; }
.platform-admin-heading h1 { margin: var(--dv-space-1) 0 var(--dv-space-3); font-size: var(--dv-title-page); line-height: var(--dv-leading-tight); letter-spacing: var(--dv-tracking-tight); }
/* Direct child only: Vue stamps this component's scope id on the root element
   of every child component, so a bare `span` rule also repainted the status
   badge and dropped its ink to muted grey on its own amber tint. */
.platform-admin-heading > div > span { color: var(--dv-text-subtle); }
.platform-admin-layout { display: grid; grid-template-columns: minmax(230px, .34fr) minmax(0, 1fr); gap: var(--dv-space-5); align-items: start; }
.registry-panel,.registry-workspace { display: grid; gap: var(--dv-space-3); }
.registry-panel { position: sticky; top: 1rem; }
.registry-search { display: grid; grid-template-columns: 1fr auto; gap: var(--dv-space-2); }
.registry-item { display: grid; gap: var(--dv-space-1); width: 100%; padding: var(--dv-space-4); text-align: left; background: var(--dv-surface); border: var(--dv-border-width) solid var(--dv-border); cursor: pointer; }
.registry-item[data-selected='true'] { border-left: .35rem solid var(--dv-accent); }
.registry-item span,.registry-item small { color: var(--dv-text-muted); overflow-wrap: anywhere; }
.registry-section { background: var(--dv-surface); border: var(--dv-border-width) solid var(--dv-border); }
.registry-section > summary { padding: var(--dv-space-4) var(--dv-space-5); font-size: var(--dv-text-md); font-weight: var(--dv-weight-bold); cursor: pointer; }
.registry-section > form,.registry-section > .unit-list { margin: 0 var(--dv-space-5) var(--dv-space-5); }
.create-section { border-top: .35rem solid var(--dv-warning); }
.selected-heading { padding: var(--dv-space-5); background: var(--dv-surface-sunken); }
.selected-heading h2 { margin: var(--dv-space-1) 0 0; font-size: 1.8rem; letter-spacing: var(--dv-tracking-tight); }
.form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--dv-space-3); }
label { display: grid; gap: var(--dv-space-1); }
label > span { color: var(--dv-text-muted); font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); letter-spacing: var(--dv-tracking-wide); text-transform: uppercase; }
input,textarea,select { min-width: 0; width: 100%; padding: var(--dv-space-3); background: var(--dv-surface); border: var(--dv-border-width) solid var(--dv-border); color: inherit; font: inherit; }
.span-two { grid-column: 1 / -1; }
.check { display: flex; flex-direction: row; gap: var(--dv-space-2); align-items: center; }
.check input { width: auto; }
.provisioning-note { padding: var(--dv-space-4); background: var(--dv-warning-soft); border-left: .3rem solid var(--dv-warning); line-height: var(--dv-leading-snug); }
.unit-list { display: grid; gap: var(--dv-space-2); }
.unit-list article { display: flex; gap: var(--dv-space-4); align-items: center; justify-content: space-between; padding: var(--dv-space-3); background: var(--dv-surface-sunken); }
.unit-list article > div { display: flex; gap: var(--dv-space-2); }
.unit-list article > div:first-child { display: grid; gap: var(--dv-space-1); }
.unit-list small { color: var(--dv-text-muted); }
.unit-form { padding-top: var(--dv-space-5); border-top: var(--dv-border-width) solid var(--dv-border); }
.unit-form h3 { margin: 0; }
.form-actions { display: flex; gap: var(--dv-space-2); }
@media (max-width: 900px) { .platform-admin-layout { grid-template-columns: 1fr; } .registry-panel { position: static; } }
@media (max-width: 640px) { .form-grid { grid-template-columns: 1fr; } .span-two { grid-column: auto; } .platform-admin-heading,.selected-heading { flex-direction: column; } }
</style>
