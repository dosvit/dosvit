<script setup lang="ts">
/*
 * The composition primitives: the shapes a page is assembled from rather than
 * the controls it is filled with.
 *
 * These were the last things every feature still hand-wrote — 26 private
 * `__layout` grids, 21 `__form` stacks, six `__gallery` variants — so each one
 * ships here with the states that actually broke on pages: a filename too long
 * for its row, a caption that wraps, a metadata line with a value missing.
 */
import WorkbenchSpecimen from '../WorkbenchSpecimen.vue'
import WorkbenchStory from '../WorkbenchStory.vue'
</script>

<template>
  <WorkbenchStory
    id="dv-masthead"
    title="dv-masthead"
    note="The banner that opens a public section. Nineteen features had grown one; what differs between them is art direction, which stays with the feature. The second specimen has nothing in the aside, which used to leave a title squeezed into 60% of the page beside empty space."
  >
    <WorkbenchSpecimen label="with an aside" width="full">
      <header class="dv-masthead">
        <div class="dv-masthead__copy">
          <p class="dv-masthead__eyebrow">Ініціатива мешканців</p>
          <h1 class="dv-masthead__title">Електронні<br />петиції</h1>
          <span class="dv-masthead__lead">
            Запропонуйте зміну, об’єднайте підтримку громади та отримайте
            офіційну відповідь у визначений строк.
          </span>
          <button class="dv-btn is-primary" type="button">Створити петицію</button>
        </div>
        <div class="dv-masthead__aside">
          <div class="dv-figure">
            <strong>248</strong>
            <span>підписів за тиждень</span>
          </div>
          <div class="dv-figure">
            <strong>12</strong>
            <span>петицій на розгляді</span>
          </div>
        </div>
      </header>
    </WorkbenchSpecimen>

    <WorkbenchSpecimen label="copy only" hint="one column, not 60%" width="full">
      <header class="dv-masthead">
        <div class="dv-masthead__copy">
          <p class="dv-masthead__eyebrow">Зворотний зв’язок громади</p>
          <h1 class="dv-masthead__title">Опитування громади</h1>
          <span class="dv-masthead__lead">
            Обирайте, коментуйте, стежте за підсумками.
          </span>
        </div>
      </header>
    </WorkbenchSpecimen>
  </WorkbenchStory>

  <WorkbenchStory
    id="dv-layout"
    title="dv-layout"
    note="Article beside a sidebar. The aside is sized in rem and the article takes the rest, so a long article cannot squeeze the sidebar; both collapse to one column under 900px."
  >
    <WorkbenchSpecimen label="article + aside" width="full">
      <div class="dv-layout">
        <div class="dv-card">
          <div class="dv-prose">
            <h3>Основний матеріал</h3>
            <p>
              Колонка статті займає весь залишок ширини. Бічна панель має
              фіксований діапазон, тож вона не росте разом із текстом.
            </p>
          </div>
        </div>
        <aside class="dv-rail">
          <div class="dv-rail__group">
            <span class="dv-rail__legend">Довідка</span>
            <dl class="dv-definition">
              <dt>Оновлено</dt>
              <dd>08.08.2026</dd>
              <dt>Відділ</dt>
              <dd>Управління містобудування</dd>
            </dl>
          </div>
        </aside>
      </div>
    </WorkbenchSpecimen>

    <WorkbenchSpecimen label="is-rail-start" width="full">
      <div class="dv-layout is-rail-start">
        <aside class="dv-rail">
          <div class="dv-rail__group">
            <span class="dv-rail__legend">Фільтри</span>
            <label class="dv-check"><input type="checkbox" checked />Чинні</label>
            <label class="dv-check"><input type="checkbox" />Архівні</label>
          </div>
        </aside>
        <div class="dv-card">
          <div class="dv-prose">
            <h3>Результати</h3>
            <p>Ті самі пропорції, дзеркально.</p>
          </div>
        </div>
      </div>
    </WorkbenchSpecimen>
  </WorkbenchStory>

  <WorkbenchStory
    id="dv-form"
    title="dv-form / dv-actions"
    note="The editor stack. The action row always spans the full width of a split form — pages that let it sit beside the last field ended up with Save floating mid-column."
  >
    <WorkbenchSpecimen label="stack" width="column">
      <form class="dv-form" @submit.prevent>
        <label class="dv-field">
          <span class="dv-label">Назва</span>
          <input class="dv-input" type="text" value="Проєкт рішення" />
        </label>
        <label class="dv-field">
          <span class="dv-label">Опис</span>
          <textarea class="dv-textarea" rows="2">Короткий виклад</textarea>
          <span class="dv-hint">До 500 символів.</span>
        </label>
        <div class="dv-actions">
          <button class="dv-btn is-primary" type="submit">Зберегти</button>
          <button class="dv-btn" type="button">Скасувати</button>
        </div>
      </form>
    </WorkbenchSpecimen>

    <WorkbenchSpecimen
      label="is-split"
      hint="action row spans both columns"
      width="full"
    >
      <form class="dv-form is-split" @submit.prevent>
        <label class="dv-field">
          <span class="dv-label">Реєстраційний номер</span>
          <input class="dv-input" type="text" value="17-04/2026" />
        </label>
        <label class="dv-field">
          <span class="dv-label">Дата ухвалення</span>
          <input class="dv-input" type="date" value="2026-08-08" />
        </label>
        <label class="dv-field dv-form__wide">
          <span class="dv-label">Повна назва</span>
          <input
            class="dv-input"
            type="text"
            value="Про внесення змін до програми соціально-економічного розвитку"
          />
        </label>
        <div class="dv-actions is-between">
          <button class="dv-btn is-danger" type="button">Видалити</button>
          <button class="dv-btn is-primary" type="submit">Опублікувати</button>
        </div>
      </form>
    </WorkbenchSpecimen>

    <WorkbenchSpecimen label="is-end" width="full">
      <div class="dv-actions is-end">
        <button class="dv-btn" type="button">Назад</button>
        <button class="dv-btn is-primary" type="button">Далі</button>
      </div>
    </WorkbenchSpecimen>
  </WorkbenchStory>

  <WorkbenchStory
    id="dv-dropzone"
    title="dv-dropzone / dv-file"
    note="Attachments. The native file input is kept and dressed, not replaced — a hidden input behind a label loses the keyboard affordance. The last row carries a filename far longer than its box."
  >
    <WorkbenchSpecimen label="picker" width="column">
      <div class="dv-dropzone">
        <span>PDF, DOCX або JPG, до 10 МБ.</span>
        <input type="file" multiple aria-label="Додати файли" />
      </div>
    </WorkbenchSpecimen>

    <WorkbenchSpecimen label="attached" width="column">
      <ul class="dv-file-list">
        <li class="dv-file">
          <Icon class="dv-file__icon" name="lucide:file-text" aria-hidden="true" />
          <span class="dv-file__name">rishennia-17-04.pdf</span>
          <span class="dv-file__size">248 КБ</span>
        </li>
        <li class="dv-file">
          <Icon class="dv-file__icon" name="lucide:file-text" aria-hidden="true" />
          <span class="dv-file__name">
            dodatok-2-do-prohramy-sotsialno-ekonomichnoho-rozvytku-2026.docx
          </span>
          <span class="dv-file__size">1,4 МБ</span>
          <button class="dv-btn is-ghost" type="button" aria-label="Прибрати">
            <Icon name="lucide:x" aria-hidden="true" />
          </button>
        </li>
      </ul>
    </WorkbenchSpecimen>
  </WorkbenchStory>

  <WorkbenchStory
    id="dv-meta"
    title="dv-meta"
    note="The byline row. Separators are drawn between items rather than typed into the markup, so a record with no author does not render a stranded dot."
  >
    <WorkbenchSpecimen label="full" width="full">
      <p class="dv-meta">
        <span>08.08.2026</span>
        <span>Відділ культури</span>
        <span>
          <Icon name="lucide:eye" aria-hidden="true" />
          1 248
        </span>
      </p>
    </WorkbenchSpecimen>

    <WorkbenchSpecimen label="single value" hint="no stranded dot" width="full">
      <p class="dv-meta"><span>08.08.2026</span></p>
    </WorkbenchSpecimen>

    <WorkbenchSpecimen label="is-plain" width="full">
      <p class="dv-meta is-plain">
        <span class="dv-tag">Чинний</span>
        <span>Оновлено вчора</span>
      </p>
    </WorkbenchSpecimen>
  </WorkbenchStory>

  <WorkbenchStory
    id="dv-gallery"
    title="dv-gallery"
    note="Image grid. Every cell is locked to one aspect ratio, so a portrait photograph among landscapes cannot knock the row out of alignment; the caption is allowed to wrap."
  >
    <WorkbenchSpecimen label="default" width="full">
      <div class="dv-gallery">
        <figure v-for="n in 4" :key="n">
          <img
            :src="`data:image/svg+xml;utf8,${encodeURIComponent(
              `<svg xmlns='http://www.w3.org/2000/svg' width='${
                n % 2 ? 400 : 300
              }' height='${n % 2 ? 300 : 400}'><rect width='100%' height='100%' fill='#c9d1d3'/></svg>`,
            )}`"
            :alt="`Світлина ${n}`"
          />
          <figcaption>
            Світлина {{ n }} — {{ n % 2 ? 'альбомна' : 'книжкова' }} орієнтація
          </figcaption>
        </figure>
      </div>
    </WorkbenchSpecimen>
  </WorkbenchStory>

  <WorkbenchStory
    id="dv-page-parts"
    title="Частини сторінки"
    note="The remaining page-level primitives, in the arrangement a real page uses them: a section nav, a section header with its action, a toolbar over a card grid, and a filter rail beside the results."
  >
    <WorkbenchSpecimen label="dv-subnav" width="full">
      <nav class="dv-subnav">
        <a class="router-link-exact-active" href="#dv-page-parts">Огляд</a>
        <a href="#dv-page-parts">Каталог</a>
        <a href="#dv-page-parts">Правила</a>
        <a class="dv-subnav__cta" href="#dv-page-parts">Подати заявку</a>
      </nav>
    </WorkbenchSpecimen>

    <WorkbenchSpecimen label="dv-section-header / dv-toolbar" width="full">
      <header class="dv-section-header">
        <h3 class="dv-section-header__title">Останні матеріали</h3>
        <a class="dv-section-header__action" href="#dv-page-parts">
          Усі матеріали
          <Icon name="lucide:arrow-right" aria-hidden="true" />
        </a>
      </header>
      <div class="dv-toolbar">
        <p aria-live="polite">Знайдено: 24</p>
        <label class="dv-field">
          <span class="dv-label">Порядок</span>
          <select class="dv-select">
            <option>Найновіші</option>
            <option>Найстаріші</option>
          </select>
        </label>
      </div>
    </WorkbenchSpecimen>

    <WorkbenchSpecimen label="dv-grid / dv-card-link" width="full">
      <div class="dv-grid">
        <article v-for="n in 3" :key="n" class="dv-card">
          <p class="dv-eyebrow">Новини</p>
          <h3 class="dv-card__title">
            <a class="dv-card-link" href="#dv-page-parts">
              Тестовий матеріал {{ n }} — про роботу громади
            </a>
          </h3>
          <p class="dv-card__text">
            Короткий опис матеріалу, який може займати два рядки.
          </p>
          <p class="dv-meta"><span>0{{ n }}.08.2026</span><span>Відділ культури</span></p>
        </article>
      </div>
    </WorkbenchSpecimen>

    <WorkbenchSpecimen label="dv-layout-rail" width="full">
      <div class="dv-layout-rail">
        <aside class="dv-rail">
          <div class="dv-rail__group">
            <span class="dv-rail__legend">Категорія</span>
            <label class="dv-check"><input type="checkbox" checked />Рішення</label>
            <label class="dv-check"><input type="checkbox" />Розпорядження</label>
          </div>
        </aside>
        <ul class="dv-list">
          <li v-for="n in 3" :key="n" class="dv-list__row">
            <span>Рішення №{{ 200 + n }}</span>
            <span class="dv-chip">PDF</span>
          </li>
        </ul>
      </div>
    </WorkbenchSpecimen>

    <WorkbenchSpecimen
      label="dv-inverse"
      hint="the panel form of the inverse band"
      width="full"
    >
      <div class="dv-inverse" style="padding: var(--dv-space-6)">
        <p class="dv-eyebrow">Наголос</p>
        <h3>Панель на інверсній поверхні</h3>
        <p>
          Кожен токен чорнила тут перевизначено, тож вторинний текст і
          <a href="#dv-page-parts">посилання</a> лишаються читомими.
        </p>
        <div class="dv-actions">
          <button class="dv-btn is-primary" type="button">Дія</button>
          <button class="dv-btn" type="button">Друга дія</button>
        </div>
      </div>
    </WorkbenchSpecimen>
  </WorkbenchStory>

  <WorkbenchStory
    id="dv-skeleton-stack"
    title="dv-skeleton-stack"
    note="What a list shows while it waits. Row height is one custom property, so a table skeleton and a card skeleton come from the same primitive."
  >
    <WorkbenchSpecimen label="table rows" width="full">
      <div class="dv-skeleton-stack" style="--dv-skeleton-row: 2.75rem">
        <span v-for="row in 4" :key="row" />
      </div>
    </WorkbenchSpecimen>

    <WorkbenchSpecimen label="card rows" width="full">
      <div class="dv-skeleton-stack" style="--dv-skeleton-row: 6rem">
        <span v-for="row in 2" :key="row" />
      </div>
    </WorkbenchSpecimen>
  </WorkbenchStory>
</template>
