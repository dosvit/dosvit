<script setup lang="ts">
import type {
  EconomicProfileDescriptionPayload,
  EconomicProfileEconomicBasePayload,
  EconomicProfileEnvironmentPayload,
  EconomicProfileGeneralPayload,
  EconomicProfileLandResourcesPayload,
  EconomicProfilePopulationPayload,
  EconomicProfileQualityOfLifePayload,
  EconomicProfileSectionPayload,
  EconomicProfileStrategyPayload,
  EconomicProfileTransportPayload,
  EconomicProfileUtilitiesPayload,
  EconomicProfileWorkforcePayload,
} from '@dosvit/contracts/economic-profile'

import { calculateLandAreas, formatHectares } from '../../economic-profile-view'
import AdminAddressEditor from './AdminAddressEditor.vue'
import AdminFieldset from './AdminFieldset.vue'
import AdminIntegerField from './AdminIntegerField.vue'
import AdminOrderedItems from './AdminOrderedItems.vue'
import AdminRichTextField from './AdminRichTextField.vue'
import AdminTextField from './AdminTextField.vue'

const payload = defineModel<EconomicProfileSectionPayload>({ required: true })
const props = defineProps<{
  readonly territorialUnits: readonly {
    readonly id: string
    readonly label: string
    readonly kind: string | null
  }[]
}>()

function territorialUnitOptions(selectedId: string) {
  const options = props.territorialUnits.map((unit) => ({
    value: unit.id,
    label: unit.kind ? `${unit.label} · ${unit.kind}` : unit.label,
  }))
  if (selectedId && !options.some((option) => option.value === selectedId)) {
    return [
      { value: selectedId, label: 'Поточний населений пункт недоступний' },
      ...options,
    ]
  }
  return options
}

type OrderedItem = {
  id: string
  position: number
}

function appendOrdered<T extends OrderedItem>(
  items: T[],
  create: (base: OrderedItem) => T,
): void {
  items.push(
    create({
      id: globalThis.crypto.randomUUID(),
      position: items.length,
    }),
  )
}

function reindex<T extends OrderedItem>(items: T[]): void {
  items.forEach((item, position) => {
    item.position = position
  })
}

function moveOrdered<T extends OrderedItem>(
  items: T[],
  index: number,
  direction: -1 | 1,
): void {
  const target = index + direction
  const item = items[index]
  if (!item || target < 0 || target >= items.length) {
    return
  }
  items.splice(index, 1)
  items.splice(target, 0, item)
  reindex(items)
}

function removeOrdered<T extends OrderedItem>(
  items: T[],
  index: number,
  label: string,
): void {
  if (
    !globalThis.confirm(
      `Видалити ${label}? Цю дію буде застосовано після збереження.`,
    )
  ) {
    return
  }
  items.splice(index, 1)
  reindex(items)
}

function confirmClear(label: string): boolean {
  return globalThis.confirm(
    `Очистити ${label}? Цю дію буде застосовано після збереження.`,
  )
}

function addGeneralAreas(section: EconomicProfileGeneralPayload): void {
  section.areas = {
    agriculturalSquareKilometres: null,
    residentialSquareKilometres: null,
    recreationalSquareKilometres: null,
    forestSquareKilometres: null,
    waterSquareKilometres: null,
  }
}

function addGeneralInstitutions(section: EconomicProfileGeneralPayload): void {
  section.institutionCounts = {
    cultural: null,
    educational: null,
    healthcare: null,
  }
}

function addTradition(section: EconomicProfileDescriptionPayload): void {
  appendOrdered(section.traditions, (base) => ({ ...base, value: '' }))
}

function addTimeline(section: EconomicProfileDescriptionPayload): void {
  appendOrdered(section.timeline, (base) => ({
    ...base,
    dateText: '',
    excerpt: null,
    body: null,
    imageAssetIds: [],
  }))
}

type StrategyTarget = EconomicProfileStrategyPayload['targets'][number]

function addStrategyValue(section: EconomicProfileStrategyPayload): void {
  appendOrdered(section.values, (base) => ({ ...base, value: '' }))
}

function addStrategyTarget(section: EconomicProfileStrategyPayload): void {
  appendOrdered(section.targets, (base) => ({
    ...base,
    title: '',
    tactics: [],
  }))
}

function addStrategyTactic(target: StrategyTarget): void {
  appendOrdered(target.tactics, (base) => ({
    ...base,
    title: '',
    actions: null,
  }))
}

type LandCategory = EconomicProfileLandResourcesPayload['categories'][number]

function addLandCategory(section: EconomicProfileLandResourcesPayload): void {
  appendOrdered(section.categories, (base) => ({
    ...base,
    title: null,
    fallbackAreaHectares: null,
    groups: [],
  }))
}

function addLandGroup(category: LandCategory): void {
  appendOrdered(category.groups, (base) => ({
    ...base,
    title: null,
    areaHectares: null,
  }))
}

function landCategoryArea(category: LandCategory): string {
  return formatHectares(
    calculateLandAreas([
      {
        fallbackAreaHectares: category.fallbackAreaHectares,
        groups: category.groups,
      },
    ]).totalArea,
  )
}

function addPopulationYear(section: EconomicProfilePopulationPayload): void {
  appendOrdered(section.yearly, (base) => ({
    ...base,
    year: null,
    residents: null,
    medianText: null,
    density: null,
    growthPercent: null,
  }))
}

function addAgeGroup(section: EconomicProfilePopulationPayload): void {
  appendOrdered(section.ageGroups, (base) => ({
    ...base,
    fromAge: null,
    toAge: null,
    colour: null,
    maleCount: null,
    malePercent: null,
    femaleCount: null,
    femalePercent: null,
  }))
}

function addAbleBodiedYear(section: EconomicProfileWorkforcePayload): void {
  appendOrdered(section.ableBodiedYearly, (base) => ({
    ...base,
    year: null,
    value: null,
  }))
}

function addEmploymentArea(section: EconomicProfileWorkforcePayload): void {
  appendOrdered(section.employmentAreas, (base) => ({
    ...base,
    title: null,
    value: null,
    percent: null,
  }))
}

function addEducationLevel(section: EconomicProfileWorkforcePayload): void {
  appendOrdered(section.educationLevels, (base) => ({
    ...base,
    key: null,
    title: null,
    value: null,
    percent: null,
  }))
}

function addUnemployment(section: EconomicProfileWorkforcePayload): void {
  section.unemployment = {
    groups: [],
    meanDurationYearly: [],
  }
}

function addUnemploymentGroup(section: EconomicProfileWorkforcePayload): void {
  if (!section.unemployment) {
    return
  }
  appendOrdered(section.unemployment.groups, (base) => ({
    ...base,
    sex: null,
    fromAge: null,
    toAge: null,
    value: null,
    percent: null,
  }))
}

function addUnemploymentDuration(
  section: EconomicProfileWorkforcePayload,
): void {
  if (!section.unemployment) {
    return
  }
  appendOrdered(section.unemployment.meanDurationYearly, (base) => ({
    ...base,
    year: null,
    duration: null,
  }))
}

type SalaryUnit = EconomicProfileWorkforcePayload['meanSalariesByUnit'][number]

function addSalaryUnit(section: EconomicProfileWorkforcePayload): void {
  appendOrdered(section.meanSalariesByUnit, (base) => ({
    ...base,
    territorialUnitId: '',
    yearly: [],
  }))
}

function addSalaryYear(unit: SalaryUnit): void {
  appendOrdered(unit.yearly, (base) => ({
    ...base,
    year: null,
    value: null,
  }))
}

function addProduction(section: EconomicProfileEconomicBasePayload): void {
  appendOrdered(section.production, (base) => ({
    ...base,
    categoryKey: null,
    title: null,
    yearly: [],
  }))
}

type Production = EconomicProfileEconomicBasePayload['production'][number]

function addProductionYear(item: Production): void {
  appendOrdered(item.yearly, (base) => ({
    ...base,
    year: null,
    value: null,
  }))
}

function addInvestment(section: EconomicProfileEconomicBasePayload): void {
  appendOrdered(section.investments, (base) => ({
    ...base,
    title: null,
    description: null,
    address: null,
    yearFrom: null,
    yearTo: null,
    worth: null,
    financing: null,
  }))
}

type Investment = EconomicProfileEconomicBasePayload['investments'][number]

function addFinancing(item: Investment): void {
  item.financing = {
    total: null,
    dfrr: null,
    municipalBudget: null,
    other: null,
  }
}

function addBusiness(section: EconomicProfileEconomicBasePayload): void {
  appendOrdered(section.businesses, (base) => ({
    ...base,
    category: null,
    number: null,
  }))
}

type Construction =
  EconomicProfileEnvironmentPayload['commercialConstruction'][number]

function addConstruction(items: Construction[]): void {
  appendOrdered(items, (base) => ({
    ...base,
    type: null,
    ownership: null,
    objectsCount: null,
    averageSquareMetrePrice: null,
    occupied: null,
    free: null,
    unfinished: null,
  }))
}

function addEducationalInstitution(
  section: EconomicProfileQualityOfLifePayload,
): void {
  appendOrdered(section.educationalInstitutions, (base) => ({
    ...base,
    typeKey: null,
    number: null,
    comment: null,
  }))
}

function addQualityCounts(section: EconomicProfileQualityOfLifePayload): void {
  section.counts = {
    fireStations: null,
    policeStations: null,
    emergencyUnits: null,
    residentialBuildings: null,
    osbb: null,
    healthcareInstitutions: null,
    medicalSocialInstitutions: null,
    sanatoriums: null,
    libraries: null,
    naturalMonuments: null,
    architecturalMonuments: null,
    stadiums: null,
    sportsPlaces: null,
    gyms: null,
    playgrounds: null,
    hotels: null,
    cateringEstablishments: null,
    museums: null,
    historicalMonuments: null,
    entertainmentEstablishments: null,
    massMedia: null,
  }
}

function addCommunication(section: EconomicProfileQualityOfLifePayload): void {
  appendOrdered(section.communications, (base) => ({
    ...base,
    title: null,
    head: null,
    phone: null,
    address: null,
    clients: null,
  }))
}

type Station = EconomicProfileTransportPayload['railwayStations'][number]

function addStation(items: Station[]): void {
  appendOrdered(items, (base) => ({
    ...base,
    name: null,
    description: null,
  }))
}

function addWater(section: EconomicProfileUtilitiesPayload): void {
  section.water = {
    networkLengthKilometres: null,
    suppliedVolume: null,
    wastewaterNetworkLengthKilometres: null,
    type: null,
    quality: null,
    state: null,
    drinkingConsumption: null,
  }
}

function addSewerage(section: EconomicProfileUtilitiesPayload): void {
  section.sewerage = {
    volume: null,
    networkLengthKilometres: null,
    treatmentPlants: null,
    networkState: null,
    treatmentPlantState: null,
  }
}

function addHeat(section: EconomicProfileUtilitiesPayload): void {
  section.heat = {
    totalNetworkLengthKilometres: null,
    populationNetworkLengthKilometres: null,
    enterpriseNetworkLengthKilometres: null,
  }
}

function addGas(section: EconomicProfileUtilitiesPayload): void {
  section.gas = {
    networkLengthKilometres: null,
    gasifiedHouseholds: null,
  }
}

function addWaste(section: EconomicProfileUtilitiesPayload): void {
  section.waste = {
    servicedHouseholdsPercent: null,
    sortingStations: null,
    utilization: null,
    disposalGrounds: null,
  }
}

function addElectricityYear(section: EconomicProfileUtilitiesPayload): void {
  appendOrdered(
    section.electricityYearly,
    (base): EconomicProfileUtilitiesPayload['electricityYearly'][number] => ({
      ...base,
      year: null,
      consumption: null,
      sourceUnit: 'legacy-kW-label',
    }),
  )
}

function selectValue<T extends string>(
  event: Event,
  allowed: readonly T[],
): T | null {
  const target = event.target
  if (!(target instanceof HTMLSelectElement)) {
    return null
  }
  return allowed.includes(target.value as T) ? (target.value as T) : null
}

function selectSex(event: Event): 'male' | 'female' | null {
  return selectValue(event, ['male', 'female'])
}

function selectOwnership(
  event: Event,
): 'private' | 'communal' | 'mixed' | null {
  return selectValue(event, ['private', 'communal', 'mixed'])
}
</script>

<template>
  <div class="payload-editor">
    <template v-if="payload.kind === 'general'">
      <AdminFieldset
        number="01"
        title="Основні показники"
        description="Дані громади та населених пунктів беруться з платформи й тут не дублюються."
      >
        <div class="dv-grid payload-editor__grid">
          <AdminIntegerField
            v-model="payload.foundationYear"
            label="Рік заснування"
            :min="1"
            :max="9999"
          />
          <AdminIntegerField
            v-model="payload.legalEntitiesCount"
            label="Кількість юридичних осіб"
          />
          <AdminTextField
            v-model="payload.distanceToRegionalCentreKilometres"
            label="Відстань до обласного центру"
            inputmode="decimal"
            unit="км"
          />
          <AdminIntegerField
            v-model="payload.entrepreneursCount"
            label="Кількість підприємців"
          />
        </div>
      </AdminFieldset>

      <AdminFieldset
        number="02"
        title="Площі"
        description="Одиниці зафіксовані як км². Імпортовані значення не перераховуються з гектарів."
      >
        <button
          v-if="!payload.areas"
          type="button"
          class="payload-editor__add"
          @click="addGeneralAreas(payload)"
        >
          + Додати показники площі
        </button>
        <div v-else class="dv-grid payload-editor__grid">
          <AdminTextField
            v-model="payload.areas.agriculturalSquareKilometres"
            label="Сільськогосподарські угіддя"
            inputmode="decimal"
            unit="км²"
          />
          <AdminTextField
            v-model="payload.areas.residentialSquareKilometres"
            label="Житлова забудова"
            inputmode="decimal"
            unit="км²"
          />
          <AdminTextField
            v-model="payload.areas.recreationalSquareKilometres"
            label="Рекреаційні території"
            inputmode="decimal"
            unit="км²"
          />
          <AdminTextField
            v-model="payload.areas.forestSquareKilometres"
            label="Лісові насадження"
            inputmode="decimal"
            unit="км²"
          />
          <AdminTextField
            v-model="payload.areas.waterSquareKilometres"
            label="Водойми"
            inputmode="decimal"
            unit="км²"
          />
          <button
            type="button"
            class="payload-editor__remove-object"
            @click="confirmClear('блок площ') && (payload.areas = null)"
          >
            Очистити весь блок площ
          </button>
        </div>
      </AdminFieldset>

      <AdminFieldset number="03" title="Заклади">
        <button
          v-if="!payload.institutionCounts"
          type="button"
          class="payload-editor__add"
          @click="addGeneralInstitutions(payload)"
        >
          + Додати кількість закладів
        </button>
        <div v-else class="dv-grid payload-editor__grid">
          <AdminIntegerField
            v-model="payload.institutionCounts.cultural"
            label="Заклади культури"
          />
          <AdminIntegerField
            v-model="payload.institutionCounts.educational"
            label="Заклади освіти"
          />
          <AdminIntegerField
            v-model="payload.institutionCounts.healthcare"
            label="Заклади охорони здоров’я"
          />
        </div>
      </AdminFieldset>
    </template>

    <template v-else-if="payload.kind === 'description'">
      <AdminFieldset number="01" title="Наратив громади">
        <AdminRichTextField v-model="payload.history" label="Історія громади" />
        <AdminRichTextField v-model="payload.location" label="Розташування" />
        <AdminRichTextField
          v-model="payload.regionalSignificance"
          label="Регіональне значення"
        />
      </AdminFieldset>

      <AdminFieldset number="02" title="Традиції">
        <AdminOrderedItems
          title="Традиції громади"
          item-label="Традиція"
          :count="payload.traditions.length"
          @add="addTradition(payload)"
          @move="
            moveOrdered(payload.traditions, $event.index, $event.direction)
          "
          @remove="removeOrdered(payload.traditions, $event, 'традицію')"
        >
          <template #default="{ index }">
            <AdminTextField
              :model-value="payload.traditions[index]?.value ?? null"
              label="Назва або короткий опис"
              @update:model-value="
                payload.traditions[index] &&
                  (payload.traditions[index].value = $event ?? '')
              "
            />
          </template>
        </AdminOrderedItems>
      </AdminFieldset>

      <AdminFieldset
        number="03"
        title="Хронологія"
        description="Після збереження подій додайте до них зображення у панелі файлів праворуч."
      >
        <AdminOrderedItems
          title="Події"
          item-label="Подія"
          :count="payload.timeline.length"
          @add="addTimeline(payload)"
          @move="moveOrdered(payload.timeline, $event.index, $event.direction)"
          @remove="removeOrdered(payload.timeline, $event, 'подію')"
        >
          <template #default="{ index }">
            <template v-if="payload.timeline[index]">
              <AdminTextField
                :model-value="payload.timeline[index].dateText"
                label="Дата або період"
                @update:model-value="
                  payload.timeline[index].dateText = $event ?? ''
                "
              />
              <AdminRichTextField
                v-model="payload.timeline[index].body"
                label="Опис події"
              />
            </template>
          </template>
        </AdminOrderedItems>
      </AdminFieldset>
    </template>

    <template v-else-if="payload.kind === 'strategy'">
      <AdminFieldset number="01" title="Стратегічна рамка">
        <AdminRichTextField v-model="payload.vision" label="Бачення громади" />
        <AdminRichTextField
          v-model="payload.economicActivity"
          label="Економічна діяльність"
        />
      </AdminFieldset>

      <AdminFieldset number="02" title="Цінності">
        <AdminOrderedItems
          title="Ключові цінності"
          item-label="Цінність"
          :count="payload.values.length"
          @add="addStrategyValue(payload)"
          @move="moveOrdered(payload.values, $event.index, $event.direction)"
          @remove="removeOrdered(payload.values, $event, 'цінність')"
        >
          <template #default="{ index }">
            <AdminTextField
              :model-value="payload.values[index]?.value ?? null"
              label="Цінність"
              @update:model-value="
                payload.values[index] &&
                  (payload.values[index].value = $event ?? '')
              "
            />
          </template>
        </AdminOrderedItems>
      </AdminFieldset>

      <AdminFieldset
        number="03"
        title="Цілі й тактики"
        description="Документи стратегії прив’язуються через спільне сховище в правій панелі."
      >
        <AdminOrderedItems
          title="Стратегічні цілі"
          item-label="Ціль"
          :count="payload.targets.length"
          @add="addStrategyTarget(payload)"
          @move="moveOrdered(payload.targets, $event.index, $event.direction)"
          @remove="removeOrdered(payload.targets, $event, 'стратегічну ціль')"
        >
          <template #default="{ index }">
            <template v-if="payload.targets[index]">
              <AdminTextField
                :model-value="payload.targets[index].title"
                label="Назва стратегічної цілі"
                @update:model-value="
                  payload.targets[index].title = $event ?? ''
                "
              />
              <AdminOrderedItems
                title="Тактичні цілі"
                item-label="Тактика"
                :count="payload.targets[index].tactics.length"
                @add="addStrategyTactic(payload.targets[index])"
                @move="
                  moveOrdered(
                    payload.targets[index].tactics,
                    $event.index,
                    $event.direction,
                  )
                "
                @remove="
                  removeOrdered(
                    payload.targets[index].tactics,
                    $event,
                    'тактичну ціль',
                  )
                "
              >
                <template #default="{ index: tacticIndex }">
                  <template
                    v-if="payload.targets[index].tactics[tacticIndex]"
                  >
                    <AdminTextField
                      :model-value="
                        payload.targets[index].tactics[tacticIndex].title
                      "
                      label="Назва тактичної цілі"
                      @update:model-value="
                        payload.targets[index].tactics[tacticIndex].title =
                          $event ?? ''
                      "
                    />
                    <AdminRichTextField
                      v-model="
                        payload.targets[index].tactics[tacticIndex].actions
                      "
                      label="Заходи"
                    />
                  </template>
                </template>
              </AdminOrderedItems>
            </template>
          </template>
        </AdminOrderedItems>
      </AdminFieldset>
    </template>

    <template v-else-if="payload.kind === 'land-resources'">
      <AdminFieldset
        number="01"
        title="Земельний фонд"
        description="Площа категорії обчислюється з груп. Резервне значення використовується лише коли груп немає."
      >
        <AdminOrderedItems
          title="Категорії земель"
          item-label="Категорія"
          :count="payload.categories.length"
          @add="addLandCategory(payload)"
          @move="
            moveOrdered(payload.categories, $event.index, $event.direction)
          "
          @remove="
            removeOrdered(payload.categories, $event, 'категорію земель')
          "
        >
          <template #default="{ index }">
            <template v-if="payload.categories[index]">
              <div class="dv-grid payload-editor__grid">
                <AdminTextField
                  v-model="payload.categories[index].title"
                  label="Назва категорії"
                />
                <AdminTextField
                  v-if="payload.categories[index].groups.length === 0"
                  v-model="payload.categories[index].fallbackAreaHectares"
                  label="Площа категорії"
                  inputmode="decimal"
                  unit="га"
                />
                <label v-else class="payload-editor__readonly">
                  <span>Обчислена площа категорії</span>
                  <output>
                    {{ landCategoryArea(payload.categories[index]) }}
                  </output>
                </label>
              </div>

              <AdminOrderedItems
                title="Групи земель"
                item-label="Група"
                :count="payload.categories[index].groups.length"
                @add="addLandGroup(payload.categories[index])"
                @move="
                  moveOrdered(
                    payload.categories[index].groups,
                    $event.index,
                    $event.direction,
                  )
                "
                @remove="
                  removeOrdered(
                    payload.categories[index].groups,
                    $event,
                    'групу земель',
                  )
                "
              >
                <template #default="{ index: groupIndex }">
                  <template
                    v-if="payload.categories[index].groups[groupIndex]"
                  >
                    <div class="dv-grid payload-editor__grid">
                      <AdminTextField
                        v-model="
                          payload.categories[index].groups[groupIndex].title
                        "
                        label="Назва групи"
                      />
                      <AdminTextField
                        v-model="
                          payload.categories[index].groups[groupIndex]
                            .areaHectares
                        "
                        label="Площа"
                        inputmode="decimal"
                        unit="га"
                      />
                    </div>
                  </template>
                </template>
              </AdminOrderedItems>
            </template>
          </template>
        </AdminOrderedItems>
      </AdminFieldset>

      <AdminFieldset
        number="02"
        title="Перелік вільних земель"
        description="Документ прив’язується зі спільного сховища у правій панелі. Комерційні ділянки лишаються в read-only панелі імпортних даних."
      >
        <p class="dv-hint payload-editor__hint">
          Оберіть роль «Перелік вільних земель» у панелі файлів.
        </p>
      </AdminFieldset>
    </template>

    <template v-else-if="payload.kind === 'population'">
      <AdminFieldset
        number="01"
        title="Динаміка населення"
        description="Роки задаються явно; форма не створює прихований діапазон від 2015 року."
      >
        <AdminOrderedItems
          title="Річні показники"
          item-label="Рік"
          :count="payload.yearly.length"
          @add="addPopulationYear(payload)"
          @move="moveOrdered(payload.yearly, $event.index, $event.direction)"
          @remove="removeOrdered(payload.yearly, $event, 'річний показник')"
        >
          <template #default="{ index }">
            <template v-if="payload.yearly[index]">
              <div class="payload-editor__series">
                <AdminIntegerField
                  v-model="payload.yearly[index].year"
                  label="Рік"
                  :min="1"
                  :max="9999"
                />
                <AdminIntegerField
                  v-model="payload.yearly[index].residents"
                  label="Мешканці"
                />
                <AdminTextField
                  v-model="payload.yearly[index].medianText"
                  label="Медіана"
                />
                <AdminTextField
                  v-model="payload.yearly[index].density"
                  label="Щільність"
                  inputmode="decimal"
                />
                <AdminTextField
                  v-model="payload.yearly[index].growthPercent"
                  label="Приріст"
                  inputmode="decimal"
                  unit="%"
                />
              </div>
            </template>
          </template>
        </AdminOrderedItems>
      </AdminFieldset>

      <AdminFieldset number="02" title="Демографічні тенденції">
        <AdminRichTextField
          v-model="payload.demographicTrends"
          label="Опис тенденцій"
        />
      </AdminFieldset>

      <AdminFieldset
        number="03"
        title="Вікова структура"
        description="Значення та відсотки зберігаються окремо; нульовий знаменник не породжує автоматичний NaN."
      >
        <AdminOrderedItems
          title="Вікові групи"
          item-label="Група"
          :count="payload.ageGroups.length"
          @add="addAgeGroup(payload)"
          @move="
            moveOrdered(payload.ageGroups, $event.index, $event.direction)
          "
          @remove="removeOrdered(payload.ageGroups, $event, 'вікову групу')"
        >
          <template #default="{ index }">
            <template v-if="payload.ageGroups[index]">
              <div class="payload-editor__series">
                <AdminIntegerField
                  v-model="payload.ageGroups[index].fromAge"
                  label="Вік від"
                />
                <AdminIntegerField
                  v-model="payload.ageGroups[index].toAge"
                  label="Вік до"
                />
                <AdminTextField
                  v-model="payload.ageGroups[index].colour"
                  label="Колір"
                  placeholder="#de2329"
                />
                <AdminTextField
                  v-model="payload.ageGroups[index].maleCount"
                  label="Чоловіки"
                  inputmode="decimal"
                />
                <AdminTextField
                  v-model="payload.ageGroups[index].malePercent"
                  label="Чоловіки"
                  inputmode="decimal"
                  unit="%"
                />
                <AdminTextField
                  v-model="payload.ageGroups[index].femaleCount"
                  label="Жінки"
                  inputmode="decimal"
                />
                <AdminTextField
                  v-model="payload.ageGroups[index].femalePercent"
                  label="Жінки"
                  inputmode="decimal"
                  unit="%"
                />
              </div>
            </template>
          </template>
        </AdminOrderedItems>
      </AdminFieldset>
    </template>

    <template v-else-if="payload.kind === 'workforce'">
      <AdminFieldset number="01" title="Ключові показники">
        <div class="dv-grid payload-editor__grid">
          <AdminIntegerField
            v-model="payload.ableBodiedCurrent"
            label="Працездатне населення"
            unit="осіб"
          />
          <AdminIntegerField
            v-model="payload.employedCurrent"
            label="Працевлаштовані"
            unit="осіб"
          />
          <AdminTextField
            v-model="payload.comfortableSalary"
            label="Комфортна зарплата"
            inputmode="decimal"
            unit="грн"
          />
          <AdminTextField
            v-model="payload.dailyMigration"
            label="Щоденна трудова міграція"
            inputmode="decimal"
          />
          <AdminIntegerField
            v-model="payload.selfEmployed"
            label="Самозайняті"
            unit="осіб"
          />
        </div>
      </AdminFieldset>

      <AdminFieldset number="02" title="Працездатне населення за роками">
        <AdminOrderedItems
          title="Річні значення"
          item-label="Рік"
          :count="payload.ableBodiedYearly.length"
          @add="addAbleBodiedYear(payload)"
          @move="
            moveOrdered(
              payload.ableBodiedYearly,
              $event.index,
              $event.direction,
            )
          "
          @remove="
            removeOrdered(
              payload.ableBodiedYearly,
              $event,
              'річний показник',
            )
          "
        >
          <template #default="{ index }">
            <template v-if="payload.ableBodiedYearly[index]">
              <div class="dv-grid payload-editor__grid">
                <AdminIntegerField
                  v-model="payload.ableBodiedYearly[index].year"
                  label="Рік"
                  :min="1"
                  :max="9999"
                />
                <AdminIntegerField
                  v-model="payload.ableBodiedYearly[index].value"
                  label="Кількість"
                  unit="осіб"
                />
              </div>
            </template>
          </template>
        </AdminOrderedItems>
      </AdminFieldset>

      <AdminFieldset number="03" title="Зайнятість та освіта">
        <AdminOrderedItems
          title="Сфери зайнятості"
          item-label="Сфера"
          :count="payload.employmentAreas.length"
          @add="addEmploymentArea(payload)"
          @move="
            moveOrdered(
              payload.employmentAreas,
              $event.index,
              $event.direction,
            )
          "
          @remove="
            removeOrdered(payload.employmentAreas, $event, 'сферу зайнятості')
          "
        >
          <template #default="{ index }">
            <template v-if="payload.employmentAreas[index]">
              <div class="payload-editor__series">
                <AdminTextField
                  v-model="payload.employmentAreas[index].title"
                  label="Назва"
                />
                <AdminIntegerField
                  v-model="payload.employmentAreas[index].value"
                  label="Кількість"
                />
                <AdminTextField
                  v-model="payload.employmentAreas[index].percent"
                  label="Частка"
                  inputmode="decimal"
                  unit="%"
                />
              </div>
            </template>
          </template>
        </AdminOrderedItems>

        <AdminOrderedItems
          title="Рівні освіти"
          item-label="Рівень"
          :count="payload.educationLevels.length"
          @add="addEducationLevel(payload)"
          @move="
            moveOrdered(
              payload.educationLevels,
              $event.index,
              $event.direction,
            )
          "
          @remove="
            removeOrdered(payload.educationLevels, $event, 'рівень освіти')
          "
        >
          <template #default="{ index }">
            <template v-if="payload.educationLevels[index]">
              <div class="payload-editor__series">
                <AdminTextField
                  v-model="payload.educationLevels[index].key"
                  label="Стабільний ключ"
                />
                <AdminTextField
                  v-model="payload.educationLevels[index].title"
                  label="Назва"
                />
                <AdminIntegerField
                  v-model="payload.educationLevels[index].value"
                  label="Кількість"
                />
                <AdminTextField
                  v-model="payload.educationLevels[index].percent"
                  label="Частка"
                  inputmode="decimal"
                  unit="%"
                />
              </div>
            </template>
          </template>
        </AdminOrderedItems>
      </AdminFieldset>

      <AdminFieldset number="04" title="Безробіття">
        <button
          v-if="!payload.unemployment"
          type="button"
          class="payload-editor__add"
          @click="addUnemployment(payload)"
        >
          + Додати показники безробіття
        </button>
        <template v-else>
          <AdminOrderedItems
            title="Групи"
            item-label="Група"
            :count="payload.unemployment.groups.length"
            @add="addUnemploymentGroup(payload)"
            @move="
              moveOrdered(
                payload.unemployment.groups,
                $event.index,
                $event.direction,
              )
            "
            @remove="
              removeOrdered(
                payload.unemployment.groups,
                $event,
                'групу безробіття',
              )
            "
          >
            <template #default="{ index }">
              <template v-if="payload.unemployment.groups[index]">
                <div class="payload-editor__series">
                  <label class="payload-editor__select">
                    <span>Стать</span>
                    <select
                      :value="payload.unemployment.groups[index].sex ?? ''"
                      @change="
                        payload.unemployment.groups[index].sex =
                          selectSex($event)
                      "
                    >
                      <option value="">Не вказано</option>
                      <option value="male">Чоловіки</option>
                      <option value="female">Жінки</option>
                    </select>
                  </label>
                  <AdminIntegerField
                    v-model="payload.unemployment.groups[index].fromAge"
                    label="Вік від"
                  />
                  <AdminIntegerField
                    v-model="payload.unemployment.groups[index].toAge"
                    label="Вік до"
                  />
                  <AdminTextField
                    v-model="payload.unemployment.groups[index].value"
                    label="Значення"
                    inputmode="decimal"
                  />
                  <AdminTextField
                    v-model="payload.unemployment.groups[index].percent"
                    label="Частка"
                    inputmode="decimal"
                    unit="%"
                  />
                </div>
              </template>
            </template>
          </AdminOrderedItems>

          <AdminOrderedItems
            title="Середня тривалість"
            item-label="Рік"
            :count="payload.unemployment.meanDurationYearly.length"
            @add="addUnemploymentDuration(payload)"
            @move="
              moveOrdered(
                payload.unemployment.meanDurationYearly,
                $event.index,
                $event.direction,
              )
            "
            @remove="
              removeOrdered(
                payload.unemployment.meanDurationYearly,
                $event,
                'річний показник тривалості',
              )
            "
          >
            <template #default="{ index }">
              <template
                v-if="payload.unemployment.meanDurationYearly[index]"
              >
                <div class="dv-grid payload-editor__grid">
                  <AdminIntegerField
                    v-model="
                      payload.unemployment.meanDurationYearly[index].year
                    "
                    label="Рік"
                    :min="1"
                    :max="9999"
                  />
                  <AdminTextField
                    v-model="
                      payload.unemployment.meanDurationYearly[index].duration
                    "
                    label="Тривалість"
                    inputmode="decimal"
                  />
                </div>
              </template>
            </template>
          </AdminOrderedItems>

          <button
            type="button"
            class="payload-editor__remove-object"
            @click="
              confirmClear('блок безробіття') &&
                (payload.unemployment = null)
            "
          >
            Очистити весь блок безробіття
          </button>
        </template>
      </AdminFieldset>

      <AdminFieldset
        number="05"
        title="Середня зарплата за населеними пунктами"
        description="Оберіть населений пункт громади та додайте річні значення."
      >
        <AdminOrderedItems
          title="Населені пункти"
          item-label="Населений пункт"
          :count="payload.meanSalariesByUnit.length"
          @add="addSalaryUnit(payload)"
          @move="
            moveOrdered(
              payload.meanSalariesByUnit,
              $event.index,
              $event.direction,
            )
          "
          @remove="
            removeOrdered(
              payload.meanSalariesByUnit,
              $event,
              'ряд зарплат населеного пункту',
            )
          "
        >
          <template #default="{ index }">
            <template v-if="payload.meanSalariesByUnit[index]">
              <label class="payload-editor__select">
                <span>Населений пункт</span>
                <select v-model="payload.meanSalariesByUnit[index].territorialUnitId" required>
                  <option value="" disabled>Оберіть населений пункт</option>
                  <option v-for="option in territorialUnitOptions(payload.meanSalariesByUnit[index].territorialUnitId)" :key="option.value" :value="option.value">{{ option.label }}</option>
                </select>
              </label>
              <AdminOrderedItems
                title="Річні значення"
                item-label="Рік"
                :count="payload.meanSalariesByUnit[index].yearly.length"
                @add="addSalaryYear(payload.meanSalariesByUnit[index])"
                @move="
                  moveOrdered(
                    payload.meanSalariesByUnit[index].yearly,
                    $event.index,
                    $event.direction,
                  )
                "
                @remove="
                  removeOrdered(
                    payload.meanSalariesByUnit[index].yearly,
                    $event,
                    'річну зарплату',
                  )
                "
              >
                <template #default="{ index: yearIndex }">
                  <template
                    v-if="
                      payload.meanSalariesByUnit[index].yearly[yearIndex]
                    "
                  >
                    <div class="dv-grid payload-editor__grid">
                      <AdminIntegerField
                        v-model="
                          payload.meanSalariesByUnit[index].yearly[yearIndex]
                            .year
                        "
                        label="Рік"
                        :min="1"
                        :max="9999"
                      />
                      <AdminTextField
                        v-model="
                          payload.meanSalariesByUnit[index].yearly[yearIndex]
                            .value
                        "
                        label="Середня зарплата"
                        inputmode="decimal"
                        unit="грн"
                      />
                    </div>
                  </template>
                </template>
              </AdminOrderedItems>
            </template>
          </template>
        </AdminOrderedItems>
      </AdminFieldset>
    </template>

    <template v-else-if="payload.kind === 'markets'">
      <AdminFieldset number="01" title="Торгівля і споживчий ринок">
        <div class="dv-grid payload-editor__grid">
          <AdminTextField
            v-model="payload.tradingArea"
            label="Торгова площа"
            inputmode="decimal"
          />
          <AdminIntegerField
            v-model="payload.tradingCompanies"
            label="Торгові підприємства"
          />
          <AdminIntegerField
            v-model="payload.registeredMarkets"
            label="Зареєстровані ринки"
          />
          <AdminTextField
            v-model="payload.registeredMarketsArea"
            label="Площа ринків"
            inputmode="decimal"
          />
          <AdminIntegerField
            v-model="payload.groceryStores"
            label="Продуктові магазини"
          />
          <AdminIntegerField
            v-model="payload.otherStores"
            label="Інші магазини"
          />
          <AdminIntegerField
            v-model="payload.entertainmentCentres"
            label="Торгово-розважальні центри"
          />
          <AdminIntegerField
            v-model="payload.supermarkets"
            label="Супермаркети"
          />
          <AdminIntegerField
            v-model="payload.cateringEstablishments"
            label="Заклади громадського харчування"
          />
        </div>
      </AdminFieldset>
      <AdminFieldset number="02" title="Підтримка місцевої економіки">
        <AdminRichTextField
          v-model="payload.localEconomicSupport"
          label="Опис програм та інструментів"
        />
      </AdminFieldset>
    </template>

    <template v-else-if="payload.kind === 'economic-base'">
      <AdminFieldset number="01" title="Огляд і прогноз">
        <AdminRichTextField v-model="payload.overview" label="Огляд секторів" />
        <AdminRichTextField
          v-model="payload.forecast"
          label="Економічний прогноз"
        />
      </AdminFieldset>

      <AdminFieldset number="02" title="Виробництво">
        <AdminOrderedItems
          title="Категорії виробництва"
          item-label="Категорія"
          :count="payload.production.length"
          @add="addProduction(payload)"
          @move="
            moveOrdered(payload.production, $event.index, $event.direction)
          "
          @remove="
            removeOrdered(payload.production, $event, 'категорію виробництва')
          "
        >
          <template #default="{ index }">
            <template v-if="payload.production[index]">
              <div class="dv-grid payload-editor__grid">
                <AdminTextField
                  v-model="payload.production[index].categoryKey"
                  label="Стабільний ключ"
                />
                <AdminTextField
                  v-model="payload.production[index].title"
                  label="Назва"
                />
              </div>
              <AdminOrderedItems
                title="Річні значення"
                item-label="Рік"
                :count="payload.production[index].yearly.length"
                @add="addProductionYear(payload.production[index])"
                @move="
                  moveOrdered(
                    payload.production[index].yearly,
                    $event.index,
                    $event.direction,
                  )
                "
                @remove="
                  removeOrdered(
                    payload.production[index].yearly,
                    $event,
                    'річний показник виробництва',
                  )
                "
              >
                <template #default="{ index: yearIndex }">
                  <template
                    v-if="payload.production[index].yearly[yearIndex]"
                  >
                    <div class="dv-grid payload-editor__grid">
                      <AdminIntegerField
                        v-model="
                          payload.production[index].yearly[yearIndex].year
                        "
                        label="Рік"
                        :min="1"
                        :max="9999"
                      />
                      <AdminTextField
                        v-model="
                          payload.production[index].yearly[yearIndex].value
                        "
                        label="Значення"
                        inputmode="decimal"
                      />
                    </div>
                  </template>
                </template>
              </AdminOrderedItems>
            </template>
          </template>
        </AdminOrderedItems>
      </AdminFieldset>

      <AdminFieldset number="03" title="Інвестиційні проєкти">
        <AdminOrderedItems
          title="Проєкти"
          item-label="Проєкт"
          :count="payload.investments.length"
          @add="addInvestment(payload)"
          @move="
            moveOrdered(payload.investments, $event.index, $event.direction)
          "
          @remove="
            removeOrdered(payload.investments, $event, 'інвестиційний проєкт')
          "
        >
          <template #default="{ index }">
            <template v-if="payload.investments[index]">
              <div class="dv-grid payload-editor__grid">
                <AdminTextField
                  v-model="payload.investments[index].title"
                  label="Назва проєкту"
                />
                <AdminTextField
                  v-model="payload.investments[index].worth"
                  label="Вартість"
                  inputmode="decimal"
                  unit="грн"
                />
                <AdminIntegerField
                  v-model="payload.investments[index].yearFrom"
                  label="Початок"
                  :min="1"
                  :max="9999"
                />
                <AdminIntegerField
                  v-model="payload.investments[index].yearTo"
                  label="Завершення"
                  :min="1"
                  :max="9999"
                />
              </div>
              <AdminRichTextField
                v-model="payload.investments[index].description"
                label="Опис проєкту"
              />
              <AdminAddressEditor
                v-model="payload.investments[index].address"
                label="Адреса проєкту"
              />
              <button
                v-if="!payload.investments[index].financing"
                type="button"
                class="payload-editor__add"
                @click="addFinancing(payload.investments[index])"
              >
                + Додати фінансування
              </button>
              <div
                v-else
                class="dv-grid payload-editor__subsection payload-editor__grid"
              >
                <AdminTextField
                  v-model="payload.investments[index].financing.total"
                  label="Загалом"
                  inputmode="decimal"
                  unit="грн"
                />
                <AdminTextField
                  v-model="payload.investments[index].financing.dfrr"
                  label="ДФРР"
                  inputmode="decimal"
                  unit="грн"
                />
                <AdminTextField
                  v-model="
                    payload.investments[index].financing.municipalBudget
                  "
                  label="Місцевий бюджет"
                  inputmode="decimal"
                  unit="грн"
                />
                <AdminTextField
                  v-model="payload.investments[index].financing.other"
                  label="Інші джерела"
                  inputmode="decimal"
                  unit="грн"
                />
              </div>
            </template>
          </template>
        </AdminOrderedItems>
      </AdminFieldset>

      <AdminFieldset number="04" title="Підприємницька структура">
        <AdminOrderedItems
          title="Категорії бізнесу"
          item-label="Категорія"
          :count="payload.businesses.length"
          @add="addBusiness(payload)"
          @move="
            moveOrdered(payload.businesses, $event.index, $event.direction)
          "
          @remove="
            removeOrdered(payload.businesses, $event, 'категорію бізнесу')
          "
        >
          <template #default="{ index }">
            <template v-if="payload.businesses[index]">
              <div class="dv-grid payload-editor__grid">
                <AdminTextField
                  v-model="payload.businesses[index].category"
                  label="Категорія"
                />
                <AdminIntegerField
                  v-model="payload.businesses[index].number"
                  label="Кількість"
                />
              </div>
            </template>
          </template>
        </AdminOrderedItems>
      </AdminFieldset>
    </template>

    <template v-else-if="payload.kind === 'environment'">
      <AdminFieldset number="01" title="Екологічна стратегія">
        <AdminRichTextField
          v-model="payload.environmentalStrategy"
          label="Стратегія та стан довкілля"
        />
      </AdminFieldset>

      <AdminFieldset
        number="02"
        title="Комерційне будівництво"
        description="Житлове будівництво та житловий фонд збережені окремо як імпортні read-only дані."
      >
        <AdminOrderedItems
          title="Типи об’єктів"
          item-label="Тип"
          :count="payload.commercialConstruction.length"
          @add="addConstruction(payload.commercialConstruction)"
          @move="
            moveOrdered(
              payload.commercialConstruction,
              $event.index,
              $event.direction,
            )
          "
          @remove="
            removeOrdered(
              payload.commercialConstruction,
              $event,
              'тип комерційного будівництва',
            )
          "
        >
          <template #default="{ index }">
            <template v-if="payload.commercialConstruction[index]">
              <div class="payload-editor__series">
                <AdminTextField
                  v-model="payload.commercialConstruction[index].type"
                  label="Тип об’єкта"
                />
                <label class="payload-editor__select">
                  <span>Форма власності</span>
                  <select
                    :value="
                      payload.commercialConstruction[index].ownership ?? ''
                    "
                    @change="
                      payload.commercialConstruction[index].ownership =
                        selectOwnership($event)
                    "
                  >
                    <option value="">Не вказано</option>
                    <option value="private">Приватна</option>
                    <option value="communal">Комунальна</option>
                    <option value="mixed">Змішана</option>
                  </select>
                </label>
                <AdminIntegerField
                  v-model="payload.commercialConstruction[index].objectsCount"
                  label="Кількість об’єктів"
                />
                <AdminTextField
                  v-model="
                    payload.commercialConstruction[index]
                      .averageSquareMetrePrice
                  "
                  label="Середня ціна за м²"
                  inputmode="decimal"
                />
                <AdminIntegerField
                  v-model="payload.commercialConstruction[index].occupied"
                  label="Зайнято"
                />
                <AdminIntegerField
                  v-model="payload.commercialConstruction[index].free"
                  label="Вільно"
                />
                <AdminIntegerField
                  v-model="payload.commercialConstruction[index].unfinished"
                  label="Незавершено"
                />
              </div>
            </template>
          </template>
        </AdminOrderedItems>
      </AdminFieldset>
    </template>

    <template v-else-if="payload.kind === 'quality-of-life'">
      <AdminFieldset number="01" title="Освітні заклади">
        <AdminOrderedItems
          title="Типи закладів"
          item-label="Тип"
          :count="payload.educationalInstitutions.length"
          @add="addEducationalInstitution(payload)"
          @move="
            moveOrdered(
              payload.educationalInstitutions,
              $event.index,
              $event.direction,
            )
          "
          @remove="
            removeOrdered(
              payload.educationalInstitutions,
              $event,
              'тип освітнього закладу',
            )
          "
        >
          <template #default="{ index }">
            <template v-if="payload.educationalInstitutions[index]">
              <div class="payload-editor__series">
                <AdminTextField
                  v-model="payload.educationalInstitutions[index].typeKey"
                  label="Стабільний ключ"
                />
                <AdminIntegerField
                  v-model="payload.educationalInstitutions[index].number"
                  label="Кількість"
                />
                <AdminTextField
                  v-model="payload.educationalInstitutions[index].comment"
                  label="Коментар"
                />
              </div>
            </template>
          </template>
        </AdminOrderedItems>
      </AdminFieldset>

      <AdminFieldset number="02" title="Послуги, культура і добробут">
        <button
          v-if="!payload.counts"
          type="button"
          class="payload-editor__add"
          @click="addQualityCounts(payload)"
        >
          + Додати кількісні показники
        </button>
        <div v-else class="dv-grid payload-editor__grid">
          <AdminIntegerField
            v-model="payload.counts.fireStations"
            label="Пожежні частини"
          />
          <AdminIntegerField
            v-model="payload.counts.policeStations"
            label="Відділення поліції"
          />
          <AdminIntegerField
            v-model="payload.counts.emergencyUnits"
            label="Підрозділи екстреної допомоги"
          />
          <AdminIntegerField
            v-model="payload.counts.residentialBuildings"
            label="Житлові будинки"
          />
          <AdminIntegerField v-model="payload.counts.osbb" label="ОСББ" />
          <AdminIntegerField
            v-model="payload.counts.healthcareInstitutions"
            label="Заклади охорони здоров’я"
          />
          <AdminIntegerField
            v-model="payload.counts.medicalSocialInstitutions"
            label="Медико-соціальні заклади"
          />
          <AdminIntegerField
            v-model="payload.counts.sanatoriums"
            label="Санаторії"
          />
          <AdminIntegerField
            v-model="payload.counts.libraries"
            label="Бібліотеки"
          />
          <AdminIntegerField
            v-model="payload.counts.naturalMonuments"
            label="Пам’ятки природи"
          />
          <AdminIntegerField
            v-model="payload.counts.architecturalMonuments"
            label="Пам’ятки архітектури"
          />
          <AdminIntegerField
            v-model="payload.counts.stadiums"
            label="Стадіони"
          />
          <AdminIntegerField
            v-model="payload.counts.sportsPlaces"
            label="Спортивні майданчики"
          />
          <AdminIntegerField
            v-model="payload.counts.gyms"
            label="Спортивні зали"
          />
          <AdminIntegerField
            v-model="payload.counts.playgrounds"
            label="Дитячі майданчики"
          />
          <AdminIntegerField
            v-model="payload.counts.hotels"
            label="Готелі"
          />
          <AdminIntegerField
            v-model="payload.counts.cateringEstablishments"
            label="Заклади харчування"
          />
          <AdminIntegerField
            v-model="payload.counts.museums"
            label="Музеї"
          />
          <AdminIntegerField
            v-model="payload.counts.historicalMonuments"
            label="Історичні пам’ятки"
          />
          <AdminIntegerField
            v-model="payload.counts.entertainmentEstablishments"
            label="Розважальні заклади"
          />
          <AdminIntegerField
            v-model="payload.counts.massMedia"
            label="Медіа"
          />
        </div>
      </AdminFieldset>

      <AdminFieldset number="03" title="Комунікаційні установи">
        <AdminOrderedItems
          title="Установи"
          item-label="Установа"
          :count="payload.communications.length"
          @add="addCommunication(payload)"
          @move="
            moveOrdered(
              payload.communications,
              $event.index,
              $event.direction,
            )
          "
          @remove="
            removeOrdered(payload.communications, $event, 'установу')
          "
        >
          <template #default="{ index }">
            <template v-if="payload.communications[index]">
              <div class="dv-grid payload-editor__grid">
                <AdminTextField
                  v-model="payload.communications[index].title"
                  label="Назва"
                />
                <AdminTextField
                  v-model="payload.communications[index].head"
                  label="Керівник"
                />
                <AdminTextField
                  v-model="payload.communications[index].phone"
                  label="Телефон"
                  type="tel"
                />
                <AdminIntegerField
                  v-model="payload.communications[index].clients"
                  label="Кількість клієнтів"
                />
              </div>
              <AdminAddressEditor
                v-model="payload.communications[index].address"
              />
            </template>
          </template>
        </AdminOrderedItems>
      </AdminFieldset>
    </template>

    <template v-else-if="payload.kind === 'transport'">
      <AdminFieldset number="01" title="Автомобільні дороги">
        <div class="dv-grid payload-editor__grid">
          <AdminTextField
            v-model="payload.totalRoadLengthKilometres"
            label="Загальна довжина доріг"
            inputmode="decimal"
            unit="км"
          />
          <AdminTextField
            v-model="payload.hardSurfaceRoadLengthKilometres"
            label="Дороги з твердим покриттям"
            inputmode="decimal"
            unit="км"
          />
        </div>
      </AdminFieldset>

      <AdminFieldset number="02" title="Залізничні станції">
        <AdminOrderedItems
          title="Станції"
          item-label="Станція"
          :count="payload.railwayStations.length"
          @add="addStation(payload.railwayStations)"
          @move="
            moveOrdered(
              payload.railwayStations,
              $event.index,
              $event.direction,
            )
          "
          @remove="
            removeOrdered(payload.railwayStations, $event, 'станцію')
          "
        >
          <template #default="{ index }">
            <template v-if="payload.railwayStations[index]">
              <AdminTextField
                v-model="payload.railwayStations[index].name"
                label="Назва"
              />
              <AdminRichTextField
                v-model="payload.railwayStations[index].description"
                label="Опис"
              />
            </template>
          </template>
        </AdminOrderedItems>
      </AdminFieldset>

      <AdminFieldset number="03" title="Автостанції">
        <AdminOrderedItems
          title="Автостанції"
          item-label="Автостанція"
          :count="payload.busStations.length"
          @add="addStation(payload.busStations)"
          @move="
            moveOrdered(payload.busStations, $event.index, $event.direction)
          "
          @remove="
            removeOrdered(payload.busStations, $event, 'автостанцію')
          "
        >
          <template #default="{ index }">
            <template v-if="payload.busStations[index]">
              <AdminTextField
                v-model="payload.busStations[index].name"
                label="Назва"
              />
              <AdminRichTextField
                v-model="payload.busStations[index].description"
                label="Опис"
              />
            </template>
          </template>
        </AdminOrderedItems>
      </AdminFieldset>
    </template>

    <template v-else-if="payload.kind === 'utilities'">
      <AdminFieldset number="01" title="Водопостачання">
        <button
          v-if="!payload.water"
          type="button"
          class="payload-editor__add"
          @click="addWater(payload)"
        >
          + Додати водопостачання
        </button>
        <template v-else>
          <div class="dv-grid payload-editor__grid">
            <AdminTextField
              v-model="payload.water.networkLengthKilometres"
              label="Довжина водогону"
              inputmode="decimal"
              unit="км"
            />
            <AdminTextField
              v-model="payload.water.suppliedVolume"
              label="Обсяг поданої води"
              inputmode="decimal"
            />
            <AdminTextField
              v-model="payload.water.wastewaterNetworkLengthKilometres"
              label="Мережа водовідведення"
              inputmode="decimal"
              unit="км"
            />
          </div>
          <AdminRichTextField
            v-model="payload.water.type"
            label="Тип водопостачання"
          />
          <AdminRichTextField
            v-model="payload.water.quality"
            label="Якість води"
          />
          <AdminRichTextField
            v-model="payload.water.state"
            label="Стан мережі"
          />
          <button
            type="button"
            class="payload-editor__remove-object"
            @click="
              confirmClear('блок водопостачання') && (payload.water = null)
            "
          >
            Очистити блок водопостачання
          </button>
        </template>
      </AdminFieldset>

      <AdminFieldset number="02" title="Каналізація й очищення">
        <button
          v-if="!payload.sewerage"
          type="button"
          class="payload-editor__add"
          @click="addSewerage(payload)"
        >
          + Додати каналізацію
        </button>
        <template v-else>
          <div class="dv-grid payload-editor__grid">
            <AdminTextField
              v-model="payload.sewerage.volume"
              label="Обсяг"
              inputmode="decimal"
            />
            <AdminTextField
              v-model="payload.sewerage.networkLengthKilometres"
              label="Довжина мережі"
              inputmode="decimal"
              unit="км"
            />
            <AdminIntegerField
              v-model="payload.sewerage.treatmentPlants"
              label="Очисні споруди"
            />
          </div>
          <AdminRichTextField
            v-model="payload.sewerage.networkState"
            label="Стан каналізаційної мережі"
          />
          <AdminRichTextField
            v-model="payload.sewerage.treatmentPlantState"
            label="Стан очисних споруд"
          />
        </template>
      </AdminFieldset>

      <AdminFieldset number="03" title="Теплопостачання">
        <button
          v-if="!payload.heat"
          type="button"
          class="payload-editor__add"
          @click="addHeat(payload)"
        >
          + Додати теплопостачання
        </button>
        <div v-else class="dv-grid payload-editor__grid">
          <AdminTextField
            v-model="payload.heat.totalNetworkLengthKilometres"
            label="Загальна довжина мережі"
            inputmode="decimal"
            unit="км"
            help="Поле редагується в адмінці, але не публікується."
          />
          <AdminTextField
            v-model="payload.heat.populationNetworkLengthKilometres"
            label="Мережа для населення"
            inputmode="decimal"
            unit="км"
          />
          <AdminTextField
            v-model="payload.heat.enterpriseNetworkLengthKilometres"
            label="Мережа для підприємств"
            inputmode="decimal"
            unit="км"
          />
        </div>
      </AdminFieldset>

      <AdminFieldset number="04" title="Електроенергія">
        <AdminOrderedItems
          title="Річне споживання"
          item-label="Рік"
          :count="payload.electricityYearly.length"
          @add="addElectricityYear(payload)"
          @move="
            moveOrdered(
              payload.electricityYearly,
              $event.index,
              $event.direction,
            )
          "
          @remove="
            removeOrdered(
              payload.electricityYearly,
              $event,
              'річний показник електроенергії',
            )
          "
        >
          <template #default="{ index }">
            <template v-if="payload.electricityYearly[index]">
              <div class="dv-grid payload-editor__grid">
                <AdminIntegerField
                  v-model="payload.electricityYearly[index].year"
                  label="Рік"
                  :min="1"
                  :max="9999"
                />
                <AdminTextField
                  v-model="payload.electricityYearly[index].consumption"
                  label="Споживання"
                  inputmode="decimal"
                  help="Введіть значення в одиниці, яку використовує громада у звітності."
                />
              </div>
            </template>
          </template>
        </AdminOrderedItems>
      </AdminFieldset>

      <AdminFieldset number="05" title="Газопостачання">
        <button
          v-if="!payload.gas"
          type="button"
          class="payload-editor__add"
          @click="addGas(payload)"
        >
          + Додати газопостачання
        </button>
        <div v-else class="dv-grid payload-editor__grid">
          <AdminTextField
            v-model="payload.gas.networkLengthKilometres"
            label="Довжина газової мережі"
            inputmode="decimal"
            unit="км"
          />
          <AdminIntegerField
            v-model="payload.gas.gasifiedHouseholds"
            label="Газифіковані домогосподарства"
          />
        </div>
      </AdminFieldset>

      <AdminFieldset number="06" title="Поводження з відходами">
        <button
          v-if="!payload.waste"
          type="button"
          class="payload-editor__add"
          @click="addWaste(payload)"
        >
          + Додати показники відходів
        </button>
        <template v-else>
          <div class="dv-grid payload-editor__grid">
            <AdminTextField
              v-model="payload.waste.servicedHouseholdsPercent"
              label="Охоплення домогосподарств"
              inputmode="decimal"
              unit="%"
            />
            <AdminIntegerField
              v-model="payload.waste.sortingStations"
              label="Сортувальні станції"
            />
          </div>
          <AdminRichTextField
            v-model="payload.waste.utilization"
            label="Утилізація"
          />
          <AdminRichTextField
            v-model="payload.waste.disposalGrounds"
            label="Місця видалення відходів"
          />
        </template>
      </AdminFieldset>
    </template>
  </div>
</template>

<style scoped>
.payload-editor {
  display: grid;
  gap: 0;
}

.payload-editor__grid,
.payload-editor__series {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--dv-space-3);
}

.payload-editor__series {
  grid-template-columns: repeat(3, minmax(120px, 1fr));
  overflow-x: auto;
}

.payload-editor__subsection {
  padding: var(--dv-space-3);
  border: var(--dv-border-width) solid var(--dv-border);
  background: var(--dv-surface);
}

.payload-editor__add,
.payload-editor__remove-object {
  justify-self: start;
  min-height: 38px;
  padding: var(--dv-space-2) var(--dv-space-3);
  color: var(--dv-text-subtle);
  background: var(--dv-surface-sunken);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: var(--dv-radius-xs);
  font: inherit;
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  cursor: pointer;
}

.payload-editor__remove-object {
  color: var(--dv-text);
  background: var(--dv-accent-soft);
  border-color: var(--dv-border);
}

.payload-editor__hint {
  margin: 0;
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
  line-height: var(--dv-leading-normal);
}

.payload-editor code {
  display: block;
  padding: var(--dv-space-2) var(--dv-space-2);
  overflow-wrap: anywhere;
  color: var(--dv-text-subtle);
  background: var(--dv-surface-sunken);
  font-size: var(--dv-text-2xs);
}

.payload-editor__readonly,
.payload-editor__select {
  display: grid;
  gap: var(--dv-space-1);
}

.payload-editor__readonly > span,
.payload-editor__select > span {
  color: var(--dv-text-subtle);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
}

.payload-editor__readonly output,
.payload-editor__select select {
  min-height: 40px;
  padding: var(--dv-space-2) var(--dv-space-3);
  color: var(--dv-text);
  background: var(--dv-surface-sunken);
  border: var(--dv-border-width) solid var(--dv-border);
  font: inherit;
  font-size: var(--dv-text-sm);
}

.payload-editor__select select {
  background: var(--dv-surface);
}

@media (max-width: 680px) {
  .payload-editor__grid,
  .payload-editor__series {
    grid-template-columns: 1fr;
  }
}
</style>
