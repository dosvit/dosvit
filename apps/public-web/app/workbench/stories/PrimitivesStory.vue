<script setup lang="ts">
/*
 * The DOSVIT primitive vocabulary from @dosvit/design-system.
 *
 * The kit above supplies behaviour; these classes supply the house style, and
 * feature pages mix the two. They are in the same workbench so a mismatch —
 * a `.dv-btn` and a kit `Button` at different heights on the same row — is
 * visible instead of being discovered on a feature page.
 */
import { Button } from '@dosvit/ui/components/button'
import { ref } from 'vue'
import WorkbenchSpecimen from '../WorkbenchSpecimen.vue'
import WorkbenchStory from '../WorkbenchStory.vue'

const segment = ref<'list' | 'map'>('list')
const page = ref(3)
</script>

<template>
  <WorkbenchStory
    id="dv-buttons"
    title="dv-btn"
    note="House buttons. The last row puts them next to the kit Button, because these two have to share one control height wherever a page mixes them."
  >
    <WorkbenchSpecimen label="variants" width="full">
      <div class="wb-row">
        <button class="dv-btn" type="button">Звичайна</button>
        <button class="dv-btn is-primary" type="button">Основна</button>
        <button class="dv-btn is-danger" type="button">Небезпечна</button>
        <button class="dv-btn is-ghost" type="button">Прозора</button>
        <button class="dv-btn" type="button" disabled>Вимкнена</button>
      </div>
    </WorkbenchSpecimen>
    <WorkbenchSpecimen label="sizes" width="full">
      <div class="wb-row">
        <button class="dv-btn is-small" type="button">Мала</button>
        <button class="dv-btn" type="button">Базова</button>
        <button class="dv-btn is-large" type="button">Велика</button>
      </div>
    </WorkbenchSpecimen>
    <WorkbenchSpecimen label="block" width="column">
      <button class="dv-btn is-primary is-block" type="button">
        На всю ширину
      </button>
    </WorkbenchSpecimen>
    <WorkbenchSpecimen
      label="beside the kit"
      hint="heights must match"
      width="full"
    >
      <div class="wb-row">
        <button class="dv-btn is-primary" type="button">dv-btn is-primary</button>
        <Button>kit Button</Button>
        <button class="dv-btn" type="button">dv-btn</button>
        <Button variant="outline">kit outline</Button>
        <button class="dv-btn is-small" type="button">dv-btn is-small</button>
        <Button size="sm">kit sm</Button>
      </div>
    </WorkbenchSpecimen>
    <WorkbenchSpecimen label="dv-action" width="full">
      <div class="wb-row">
        <a class="dv-action" href="#dv-buttons">
          Усі новини
          <Icon name="lucide:arrow-right" aria-hidden="true" />
        </a>
        <a class="dv-action" href="#dv-buttons">
          <Icon name="lucide:download" aria-hidden="true" />
          Завантажити PDF
        </a>
      </div>
    </WorkbenchSpecimen>
  </WorkbenchStory>

  <WorkbenchStory
    id="dv-chips"
    title="dv-chip / dv-tag"
    note="Status chips in every tone, and the tag list used for category links."
  >
    <WorkbenchSpecimen label="chips" width="full">
      <div class="wb-row">
        <span class="dv-chip">Нейтральний</span>
        <span class="dv-chip is-accent">Акцент</span>
        <span class="dv-chip is-info">Інформація</span>
        <span class="dv-chip is-success">Успіх</span>
        <span class="dv-chip is-warning">Попередження</span>
        <span class="dv-chip is-danger">Помилка</span>
        <span class="dv-chip is-tinted">Тонований</span>
      </div>
    </WorkbenchSpecimen>
    <WorkbenchSpecimen label="tags" width="full">
      <div class="dv-tag-list">
        <a class="dv-tag" href="#dv-chips">Освіта</a>
        <a class="dv-tag" href="#dv-chips">Благоустрій</a>
        <a class="dv-tag" href="#dv-chips">Соціальний захист</a>
        <a class="dv-tag" href="#dv-chips">
          Житлово-комунальне господарство
        </a>
      </div>
    </WorkbenchSpecimen>
  </WorkbenchStory>

  <WorkbenchStory
    id="dv-fields"
    title="dv-input / dv-textarea / dv-field"
    note="House form controls. The select is intentionally absent: every single-choice select on the public site is now the kit component."
  >
    <div class="wb-grid">
      <WorkbenchSpecimen label="input" width="column">
        <div class="dv-field">
          <label class="dv-label" for="wb-dv-input">Назва</label>
          <input id="wb-dv-input" class="dv-input" placeholder="Введіть назву" />
          <p class="dv-hint">Не більше 120 символів.</p>
        </div>
      </WorkbenchSpecimen>
      <WorkbenchSpecimen label="input invalid" width="column">
        <div class="dv-field">
          <label class="dv-label" for="wb-dv-input-invalid">Назва</label>
          <input
            id="wb-dv-input-invalid"
            class="dv-input"
            aria-invalid="true"
            value=""
          />
          <p class="dv-error">Це поле обов'язкове.</p>
        </div>
      </WorkbenchSpecimen>
      <WorkbenchSpecimen label="input disabled" width="column">
        <div class="dv-field">
          <label class="dv-label" for="wb-dv-input-disabled">Реєстровий номер</label>
          <input id="wb-dv-input-disabled" class="dv-input" value="УК-2026-0142" disabled />
        </div>
      </WorkbenchSpecimen>
      <WorkbenchSpecimen label="textarea" width="column">
        <div class="dv-field">
          <label class="dv-label" for="wb-dv-textarea">Суть звернення</label>
          <textarea
            id="wb-dv-textarea"
            class="dv-textarea"
            rows="4"
            placeholder="Опишіть ситуацію"
          />
        </div>
      </WorkbenchSpecimen>
      <WorkbenchSpecimen label="fieldset" width="column">
        <fieldset class="dv-fieldset">
          <legend class="dv-fieldset__legend">Спосіб отримання відповіді</legend>
          <label class="wb-check">
            <input type="radio" name="wb-delivery" checked />
            Електронною поштою
          </label>
          <label class="wb-check">
            <input type="radio" name="wb-delivery" />
            Поштою на адресу проживання
          </label>
        </fieldset>
      </WorkbenchSpecimen>
    </div>
  </WorkbenchStory>

  <WorkbenchStory
    id="dv-feedback"
    title="dv-notice / dv-empty / dv-state"
    note="Page-level feedback: notices in four tones, the empty result, and the loading and error states a list can be in."
  >
    <div class="wb-grid">
      <WorkbenchSpecimen label="notice" width="full">
        <div class="wb-stack">
          <div class="dv-notice">
            <p class="dv-notice__title">Планові роботи</p>
            <p>Сервіс буде недоступний 12 серпня з 22:00 до 23:00.</p>
          </div>
          <div class="dv-notice is-success">
            <p class="dv-notice__title">Звернення зареєстровано</p>
            <p>Номер вашого звернення — УК-2026-0142.</p>
          </div>
          <div class="dv-notice is-warning">
            <p class="dv-notice__title">Строк подання спливає</p>
            <p>Прийом проєктів завершується за три дні.</p>
          </div>
          <div class="dv-notice is-danger">
            <p class="dv-notice__title">Не вдалося завантажити дані</p>
            <p>Спробуйте оновити сторінку.</p>
          </div>
        </div>
      </WorkbenchSpecimen>
      <WorkbenchSpecimen label="empty" width="full">
        <div class="dv-empty">
          <span class="dv-empty__icon">
            <Icon name="lucide:search-x" aria-hidden="true" />
          </span>
          <p class="dv-empty__title">Нічого не знайдено</p>
          <p class="dv-empty__text">
            Спробуйте змінити пошуковий запит або скинути фільтри.
          </p>
        </div>
      </WorkbenchSpecimen>
      <WorkbenchSpecimen label="state" width="full">
        <div class="wb-stack">
          <p class="dv-state">Завантаження…</p>
          <p class="dv-state is-error">Не вдалося отримати перелік документів.</p>
        </div>
      </WorkbenchSpecimen>
    </div>
  </WorkbenchStory>

  <WorkbenchStory
    id="dv-progress"
    title="dv-progress / dv-accordion"
    note="A measured bar and a disclosure row, each at its boundaries: empty, part-way, complete; collapsed, expanded, nested."
  >
    <div class="wb-grid">
      <WorkbenchSpecimen label="progress · empty" width="column">
        <div class="dv-progress">
          <div class="dv-progress__figures">
            <strong class="dv-progress__value">0</strong>
            <span class="dv-progress__label">з 250 підписів</span>
            <b class="dv-progress__percent">0%</b>
          </div>
          <div
            class="dv-progress__track"
            role="progressbar"
            aria-valuenow="0"
            aria-valuemin="0"
            aria-valuemax="250"
            aria-label="0 з 250 підписів"
          >
            <i class="dv-progress__bar" style="width: 0%" />
          </div>
        </div>
      </WorkbenchSpecimen>

      <WorkbenchSpecimen label="progress · part-way" width="column">
        <div class="dv-progress">
          <div class="dv-progress__figures">
            <strong class="dv-progress__value">124</strong>
            <span class="dv-progress__label">з 250 підписів</span>
            <b class="dv-progress__percent">50%</b>
          </div>
          <div
            class="dv-progress__track"
            role="progressbar"
            aria-valuenow="124"
            aria-valuemin="0"
            aria-valuemax="250"
            aria-label="124 з 250 підписів"
          >
            <i class="dv-progress__bar" style="width: 50%" />
          </div>
        </div>
      </WorkbenchSpecimen>

      <WorkbenchSpecimen label="progress · complete, compact" width="column">
        <div class="dv-progress is-compact">
          <div class="dv-progress__figures">
            <strong class="dv-progress__value">250</strong>
            <span class="dv-progress__label">з 250 підписів</span>
            <b class="dv-progress__percent">100%</b>
          </div>
          <div
            class="dv-progress__track"
            role="progressbar"
            aria-valuenow="250"
            aria-valuemin="0"
            aria-valuemax="250"
            aria-label="250 з 250 підписів"
          >
            <i class="dv-progress__bar" style="width: 100%" />
          </div>
        </div>
      </WorkbenchSpecimen>

      <WorkbenchSpecimen label="progress · bare track" width="column">
        <div class="dv-progress">
          <div
            class="dv-progress__track"
            role="progressbar"
            aria-valuenow="30"
            aria-valuemin="0"
            aria-valuemax="100"
            aria-label="30 відсотків"
          >
            <i class="dv-progress__bar" style="width: 30%" />
          </div>
        </div>
      </WorkbenchSpecimen>

      <WorkbenchSpecimen label="accordion · collapsed and expanded" width="full">
        <div>
          <details class="dv-accordion has-marker">
            <summary>
              <span class="dv-accordion__marker" aria-hidden="true" />
              <span class="dv-accordion__copy">
                <strong class="dv-accordion__title">Загальна характеристика</strong>
                <small class="dv-accordion__summary">3 змістові блоки</small>
              </span>
              <span class="dv-accordion__icon" aria-hidden="true">
                <Icon name="lucide:plus" />
              </span>
            </summary>
            <div class="dv-accordion__content">
              <p class="dv-prose">Вміст розділу розкривається під заголовком.</p>
            </div>
          </details>
          <details class="dv-accordion has-marker" open>
            <summary>
              <span class="dv-accordion__marker" aria-hidden="true" />
              <span class="dv-accordion__copy">
                <strong class="dv-accordion__title">Опис громади</strong>
                <small class="dv-accordion__summary">5 змістових блоків</small>
              </span>
              <span class="dv-accordion__icon" aria-hidden="true">
                <Icon name="lucide:plus" />
              </span>
            </summary>
            <div class="dv-accordion__content">
              <p class="dv-prose">Розгорнутий стан: глиф повертається, а не сам значок.</p>
            </div>
          </details>
          <details class="dv-accordion">
            <summary>
              <span class="dv-accordion__copy">
                <strong class="dv-accordion__title">Без маркера й підпису</strong>
              </span>
              <span class="dv-accordion__icon" aria-hidden="true">
                <Icon name="lucide:plus" />
              </span>
            </summary>
            <div class="dv-accordion__content">
              <p class="dv-prose">Рядок без маркера, з однією лише назвою.</p>
            </div>
          </details>
        </div>
      </WorkbenchSpecimen>
    </div>
  </WorkbenchStory>

  <WorkbenchStory
    id="dv-navigation"
    title="dv-segmented / dv-stepper / dv-pagination / dv-breadcrumbs"
    note="Navigation controls, each in its selected and boundary states."
  >
    <div class="wb-grid">
      <WorkbenchSpecimen label="segmented" width="full">
        <div class="dv-segmented" role="group" aria-label="Вигляд">
          <button
            type="button"
            :aria-pressed="segment === 'list'"
            @click="segment = 'list'"
          >
            Список
          </button>
          <button
            type="button"
            :aria-pressed="segment === 'map'"
            @click="segment = 'map'"
          >
            Карта
          </button>
        </div>
      </WorkbenchSpecimen>
      <WorkbenchSpecimen label="stepper" width="full">
        <div class="dv-stepper">
          <button type="button" aria-label="Попередній місяць">
            <Icon name="lucide:arrow-left" aria-hidden="true" />
          </button>
          <span class="dv-stepper__label">Серпень 2026</span>
          <button type="button" aria-label="Наступний місяць">
            <Icon name="lucide:arrow-right" aria-hidden="true" />
          </button>
        </div>
      </WorkbenchSpecimen>
      <WorkbenchSpecimen label="pagination" width="full">
        <nav class="dv-pagination" aria-label="Сторінки">
          <button class="dv-btn is-small" type="button" @click="page = Math.max(1, page - 1)">
            Назад
          </button>
          <span class="dv-pagination__status">Сторінка {{ page }} з 12</span>
          <button class="dv-btn is-small" type="button" @click="page = Math.min(12, page + 1)">
            Далі
          </button>
        </nav>
      </WorkbenchSpecimen>
      <WorkbenchSpecimen label="pagination at boundary" width="full">
        <nav class="dv-pagination" aria-label="Сторінки, межа">
          <button class="dv-btn is-small" type="button" disabled>Назад</button>
          <span class="dv-pagination__status">Сторінка 1 з 1</span>
          <button class="dv-btn is-small" type="button" disabled>Далі</button>
        </nav>
      </WorkbenchSpecimen>
      <WorkbenchSpecimen label="breadcrumbs" width="full">
        <nav class="dv-breadcrumbs" aria-label="Навігаційний ланцюжок">
          <a href="#dv-navigation">Головна</a>
          <span aria-hidden="true">/</span>
          <a href="#dv-navigation">Документи</a>
          <span aria-hidden="true">/</span>
          <span>Рішення виконавчого комітету</span>
        </nav>
      </WorkbenchSpecimen>
    </div>
  </WorkbenchStory>

  <WorkbenchStory
    id="dv-data"
    title="dv-table / dv-definition / dv-metric / dv-list"
    note="Data presentation. The table is inside its scroll container, which is the form every wide table has to ship in on a 390px viewport."
  >
    <WorkbenchSpecimen label="table" width="full">
      <div
        class="dv-table-scroll"
        role="region"
        tabindex="0"
        aria-label="Перелік договорів"
      >
        <table class="dv-table">
          <thead>
            <tr>
              <th scope="col">Номер</th>
              <th scope="col">Предмет закупівлі</th>
              <th scope="col">Постачальник</th>
              <th scope="col">Сума, грн</th>
              <th scope="col">Дата</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in 3" :key="row">
              <td>УК-2026-014{{ row }}</td>
              <td>Поточний ремонт дорожнього покриття</td>
              <td>ТОВ «Шляхбуд»</td>
              <td>1 248 300,00</td>
              <td>0{{ row }}.08.2026</td>
            </tr>
          </tbody>
        </table>
      </div>
    </WorkbenchSpecimen>
    <div class="wb-grid">
      <WorkbenchSpecimen label="definition list" width="full">
        <dl class="dv-definition">
          <dt>Замовник</dt>
          <dd>Виконавчий комітет</dd>
          <dt>Спосіб закупівлі</dt>
          <dd>Відкриті торги</dd>
          <dt>Статус</dt>
          <dd>Завершено</dd>
        </dl>
      </WorkbenchSpecimen>
      <WorkbenchSpecimen label="metrics" width="full">
        <div class="wb-row">
          <div class="dv-metric">
            <span class="dv-metric__value">1 248</span>
            <span class="dv-metric__label">Звернень за рік</span>
            <span class="dv-metric__note">+12% до 2025</span>
          </div>
          <div class="dv-metric">
            <span class="dv-metric__value">96%</span>
            <span class="dv-metric__label">Розглянуто вчасно</span>
          </div>
        </div>
      </WorkbenchSpecimen>
      <WorkbenchSpecimen label="list rows" width="full">
        <ul class="dv-list">
          <li v-for="row in 3" :key="row" class="dv-list__row">
            <span>Рішення №{{ 140 + row }} від 0{{ row }}.08.2026</span>
            <span class="dv-chip">PDF</span>
          </li>
        </ul>
      </WorkbenchSpecimen>
    </div>
  </WorkbenchStory>

  <WorkbenchStory
    id="dv-tiles"
    title="dv-tiles"
    note="The signature service grid. Each tile takes its fill from --dv-tile-color, so the row proves that the label stays legible across the whole palette."
  >
    <div class="dv-tiles">
      <a
        v-for="tile in [
          { color: 'var(--dv-accent-base)', icon: 'lucide:inbox', label: 'Звернення' },
          { color: '#1f7a5a', icon: 'lucide:folder-open', label: 'Документи' },
          { color: '#8a4bc4', icon: 'lucide:calendar-x', label: 'Події' },
          { color: '#b8541f', icon: 'lucide:building-2', label: 'Підприємства' },
          { color: '#0f5fa8', icon: 'lucide:message-circle', label: 'Петиції' },
          { color: '#7a1f3d', icon: 'lucide:user-round', label: 'Вакансії' },
        ]"
        :key="tile.label"
        class="dv-tile"
        href="#dv-tiles"
        :style="{ '--dv-tile-color': tile.color }"
      >
        <span class="dv-tile__icon">
          <Icon :name="tile.icon" aria-hidden="true" />
        </span>
        <span class="dv-tile__label">{{ tile.label }}</span>
      </a>
    </div>
  </WorkbenchStory>
</template>

<style scoped>
.wb-grid {
  display: grid;
  gap: var(--dv-space-5);
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 20rem), 1fr));
  align-items: start;
}

.wb-row {
  display: flex;
  flex-wrap: wrap;
  gap: var(--dv-space-3);
  align-items: center;
}

.wb-stack {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: var(--dv-space-3);
}

.wb-check {
  display: flex;
  gap: var(--dv-space-2);
  align-items: center;
  font-size: var(--dv-text-sm);
}
</style>
