<script setup lang="ts">
/*
 * Form controls. Select carries the most states because it is the control the
 * public pages use most: sort order, category, status, year. Each specimen is
 * held in a column the width of a real filter-bar cell so that a long option
 * label is proven to truncate rather than to stretch the bar.
 */
import { Checkbox } from '@dosvit/ui/components/checkbox'
import { Input } from '@dosvit/ui/components/input'
import { Label } from '@dosvit/ui/components/label'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from '@dosvit/ui/components/select'
import { ref } from 'vue'
import WorkbenchSpecimen from '../WorkbenchSpecimen.vue'
import WorkbenchStory from '../WorkbenchStory.vue'

const text = ref('Іванов Іван Іванович')
const empty = ref('')
const invalid = ref('не-пошта')
const checkedOn = ref(true)
const checkedOff = ref(false)
const checkedMixed = ref<boolean | 'indeterminate'>('indeterminate')

const sortValue = ref('newest')
const chosen = ref('newest')
const longValue = ref('very-long')
const yearValue = ref('2026')
const categoryValue = ref('')
const topicValue = ref('')
const unitValue = ref('')

const years = Array.from({ length: 24 }, (_unused, index) =>
  String(2026 - index),
)
</script>

<template>
  <WorkbenchStory
    id="input"
    title="Input"
    note="Text entry at every state the forms reach: empty, filled, placeholder-only, read-only, disabled and aria-invalid."
  >
    <div class="wb-grid">
      <WorkbenchSpecimen label="empty" width="column">
        <Input v-model="empty" placeholder="Прізвище, ім'я, по батькові" />
      </WorkbenchSpecimen>
      <WorkbenchSpecimen label="filled" width="column">
        <Input v-model="text" aria-label="Заповнене поле" />
      </WorkbenchSpecimen>
      <WorkbenchSpecimen label="disabled" width="column">
        <Input model-value="Недоступне поле" disabled aria-label="Недоступне поле" />
      </WorkbenchSpecimen>
      <WorkbenchSpecimen label="readonly" width="column">
        <Input model-value="Лише для читання" readonly aria-label="Лише для читання" />
      </WorkbenchSpecimen>
      <WorkbenchSpecimen label="aria-invalid" width="column">
        <Input v-model="invalid" aria-invalid="true" aria-label="Помилкове значення" />
      </WorkbenchSpecimen>
      <WorkbenchSpecimen label="type=search" width="column">
        <Input type="search" placeholder="Пошук за назвою" />
      </WorkbenchSpecimen>
      <WorkbenchSpecimen label="type=number" width="column">
        <Input type="number" model-value="1500" aria-label="Число" />
      </WorkbenchSpecimen>
      <WorkbenchSpecimen label="with label + hint" width="column">
        <div class="wb-field">
          <Label for="wb-input-labelled">Електронна пошта</Label>
          <Input id="wb-input-labelled" type="email" placeholder="you@gromada.ua" />
          <p class="dv-hint">Надішлемо підтвердження на цю адресу.</p>
        </div>
      </WorkbenchSpecimen>
      <WorkbenchSpecimen label="with label + error" width="column">
        <div class="wb-field">
          <Label for="wb-input-error">Електронна пошта</Label>
          <Input
            id="wb-input-error"
            aria-invalid="true"
            aria-describedby="wb-input-error-message"
            model-value="не-пошта"
          />
          <p id="wb-input-error-message" class="dv-error">
            Вкажіть адресу у форматі name@example.com.
          </p>
        </div>
      </WorkbenchSpecimen>
    </div>
  </WorkbenchStory>

  <WorkbenchStory
    id="checkbox"
    title="Checkbox"
    note="Checked, unchecked, indeterminate and disabled, each with and without a bound label."
  >
    <div class="wb-grid">
      <WorkbenchSpecimen label="states" width="full">
        <div class="wb-row">
          <Checkbox v-model="checkedOff" aria-label="Не позначено" />
          <Checkbox v-model="checkedOn" aria-label="Позначено" />
          <Checkbox v-model="checkedMixed" aria-label="Частково позначено" />
          <Checkbox :model-value="false" disabled aria-label="Вимкнено" />
          <Checkbox :model-value="true" disabled aria-label="Вимкнено, позначено" />
          <Checkbox
            :model-value="false"
            aria-invalid="true"
            aria-label="Помилка"
          />
        </div>
      </WorkbenchSpecimen>
      <WorkbenchSpecimen label="with label" width="column">
        <div class="wb-check-list">
          <Label class="wb-check">
            <Checkbox v-model="checkedOn" />
            Погоджуюсь на обробку персональних даних
          </Label>
          <Label class="wb-check">
            <Checkbox v-model="checkedOff" />
            Отримувати сповіщення електронною поштою
          </Label>
        </div>
      </WorkbenchSpecimen>
    </div>
  </WorkbenchStory>

  <WorkbenchStory
    id="select"
    title="Select"
    note="The kit select replaces every native <select> on the public site. Native selects paint their popup with operating-system chrome, so on a dark desktop theme they render a dark panel with an orange highlight inside an otherwise light page."
  >
    <div class="wb-grid">
      <WorkbenchSpecimen label="placeholder" width="column">
        <Select v-model="categoryValue">
          <SelectTrigger class="w-full" aria-label="Категорія">
            <SelectValue placeholder="Усі категорії" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="news">Новини</SelectItem>
            <SelectItem value="events">Події</SelectItem>
            <SelectItem value="documents">Документи</SelectItem>
          </SelectContent>
        </Select>
      </WorkbenchSpecimen>

      <WorkbenchSpecimen label="selected" width="column">
        <Select v-model="chosen">
          <SelectTrigger class="w-full" aria-label="Сортування">
            <SelectValue placeholder="Сортування" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="newest">Спочатку нові</SelectItem>
            <SelectItem value="oldest">Спочатку старі</SelectItem>
            <SelectItem value="popular">За популярністю</SelectItem>
          </SelectContent>
        </Select>
      </WorkbenchSpecimen>

      <WorkbenchSpecimen label="size=sm" width="column">
        <Select v-model="sortValue">
          <SelectTrigger size="sm" class="w-full" aria-label="Сортування, мала">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="newest">Спочатку нові</SelectItem>
            <SelectItem value="oldest">Спочатку старі</SelectItem>
          </SelectContent>
        </Select>
      </WorkbenchSpecimen>

      <WorkbenchSpecimen label="disabled" width="column">
        <Select disabled model-value="newest">
          <SelectTrigger class="w-full" aria-label="Недоступний вибір">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="newest">Спочатку нові</SelectItem>
          </SelectContent>
        </Select>
      </WorkbenchSpecimen>

      <WorkbenchSpecimen label="aria-invalid" width="column">
        <Select v-model="topicValue">
          <SelectTrigger class="w-full" aria-invalid="true" aria-label="Тема звернення">
            <SelectValue placeholder="Оберіть тему звернення" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="road">Дороги та тротуари</SelectItem>
            <SelectItem value="light">Вуличне освітлення</SelectItem>
          </SelectContent>
        </Select>
      </WorkbenchSpecimen>

      <WorkbenchSpecimen
        label="long option"
        hint="truncates, never widens the cell"
        width="column"
      >
        <Select v-model="longValue">
          <SelectTrigger class="w-full" aria-label="Підрозділ">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="very-long">
              Управління житлово-комунального господарства та благоустрою
              територіальної громади
            </SelectItem>
            <SelectItem value="short">Відділ культури</SelectItem>
          </SelectContent>
        </Select>
      </WorkbenchSpecimen>

      <WorkbenchSpecimen label="grouped + separator" width="column">
        <Select v-model="unitValue">
          <SelectTrigger class="w-full" aria-label="Підрозділ, згрупований">
            <SelectValue placeholder="Оберіть підрозділ" />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectLabel>Виконавчі органи</SelectLabel>
              <SelectItem value="executive">Виконавчий комітет</SelectItem>
              <SelectItem value="finance">Фінансове управління</SelectItem>
            </SelectGroup>
            <SelectSeparator />
            <SelectGroup>
              <SelectLabel>Комунальні підприємства</SelectLabel>
              <SelectItem value="water">КП «Водоканал»</SelectItem>
              <SelectItem value="heat" disabled>
                КП «Теплокомуненерго» (недоступно)
              </SelectItem>
            </SelectGroup>
          </SelectContent>
        </Select>
      </WorkbenchSpecimen>

      <WorkbenchSpecimen
        label="long list"
        hint="scrolls inside the popup"
        width="column"
      >
        <Select v-model="yearValue">
          <SelectTrigger class="w-full" aria-label="Рік">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem v-for="year in years" :key="year" :value="year">
              {{ year }} рік
            </SelectItem>
          </SelectContent>
        </Select>
      </WorkbenchSpecimen>
    </div>
  </WorkbenchStory>
</template>

<style scoped>
.wb-grid {
  display: grid;
  gap: var(--dv-space-5);
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr));
  align-items: start;
}

.wb-row {
  display: flex;
  flex-wrap: wrap;
  gap: var(--dv-space-3);
  align-items: center;
}

.wb-field {
  display: flex;
  flex-direction: column;
  gap: var(--dv-space-2);
}

.wb-check-list {
  display: flex;
  flex-direction: column;
  gap: var(--dv-space-3);
}

.wb-check {
  display: flex;
  gap: var(--dv-space-2);
  align-items: start;
  font-size: var(--dv-text-sm);
  font-weight: var(--dv-weight-regular);
  line-height: var(--dv-leading-normal);
}
</style>
