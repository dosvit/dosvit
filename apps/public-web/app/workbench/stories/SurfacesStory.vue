<script setup lang="ts">
/*
 * Surfaces and feedback: alert, card, separator, skeleton and the range
 * calendar on its own.
 *
 * The calendar is here as well as inside DateRangeField because its grid,
 * stepper and range highlight are worth judging at full size, away from the
 * popover that constrains them.
 */
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from '@dosvit/ui/components/alert'
import { Badge } from '@dosvit/ui/components/badge'
import { Button } from '@dosvit/ui/components/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@dosvit/ui/components/card'
import { RangeCalendar } from '@dosvit/ui/components/range-calendar'
import { Separator } from '@dosvit/ui/components/separator'
import { Skeleton } from '@dosvit/ui/components/skeleton'
import type { DateRange } from '@dosvit/ui/lib/date-range'
import { isoDateRange } from '@dosvit/ui/lib/date-range'
import { shallowRef } from 'vue'
import WorkbenchSpecimen from '../WorkbenchSpecimen.vue'
import WorkbenchStory from '../WorkbenchStory.vue'

/* Fixed dates: a calendar seeded from the clock would make every screenshot
   of this page differ from the last. */
/*
 * shallowRef, not ref: `ref` deep-unwraps its argument, which rewrites the
 * calendar value structurally and drops the private brand that distinguishes
 * the members of `DateValue`. The calendar then rejects its own model.
 */
const selectedRange = shallowRef<DateRange>(
  isoDateRange('2026-08-04', '2026-08-19'),
)
const emptyCalendar = shallowRef<DateRange>(isoDateRange('', ''))
</script>

<template>
  <WorkbenchStory
    id="alert"
    title="Alert"
    note="Inline notice. Both variants are shown with and without an icon, and with a description long enough to wrap."
  >
    <div class="wb-grid">
      <WorkbenchSpecimen label="default" width="full">
        <Alert>
          <Icon name="lucide:info" aria-hidden="true" />
          <AlertTitle>Прийом звернень тимчасово обмежено</AlertTitle>
          <AlertDescription>
            Через технічні роботи подання нових звернень буде доступне з 9:00
            наступного робочого дня.
          </AlertDescription>
        </Alert>
      </WorkbenchSpecimen>
      <WorkbenchSpecimen label="destructive" width="full">
        <Alert variant="destructive">
          <Icon name="lucide:triangle-alert" aria-hidden="true" />
          <AlertTitle>Не вдалося зберегти чернетку</AlertTitle>
          <AlertDescription>
            Перевірте з'єднання та спробуйте ще раз. Введений текст збережено у
            цьому вікні.
          </AlertDescription>
        </Alert>
      </WorkbenchSpecimen>
      <WorkbenchSpecimen label="title only" width="full">
        <Alert>
          <AlertTitle>Документ оновлено 4 серпня 2026 року.</AlertTitle>
        </Alert>
      </WorkbenchSpecimen>
      <WorkbenchSpecimen label="no icon" width="full">
        <Alert variant="destructive">
          <AlertTitle>Петицію відхилено</AlertTitle>
          <AlertDescription>
            Не набрано необхідної кількості підписів у встановлений строк.
          </AlertDescription>
        </Alert>
      </WorkbenchSpecimen>
    </div>
  </WorkbenchStory>

  <WorkbenchStory
    id="card"
    title="Card"
    note="Panel with header, description, content and actions, plus the loading placeholder it is replaced by."
  >
    <div class="wb-grid">
      <WorkbenchSpecimen label="full" width="full">
        <Card>
          <CardHeader>
            <CardTitle>Бюджет участі 2026</CardTitle>
            <CardDescription>
              Прийом проєктів триває до 30 вересня 2026 року.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <p>
              Мешканці громади можуть подати проєкт благоустрою та проголосувати
              за проєкти сусідів.
            </p>
          </CardContent>
        </Card>
      </WorkbenchSpecimen>
      <WorkbenchSpecimen label="with actions" width="full">
        <Card>
          <CardHeader>
            <CardTitle>Петиція №142</CardTitle>
            <CardDescription>Зібрано 218 з 250 підписів.</CardDescription>
          </CardHeader>
          <CardContent>
            <div class="wb-row">
              <Badge variant="secondary">Триває збір</Badge>
              <Badge variant="outline">До 12 вересня</Badge>
            </div>
          </CardContent>
          <CardContent>
            <div class="wb-row">
              <Button size="sm">Підписати</Button>
              <Button size="sm" variant="outline">Поділитися</Button>
            </div>
          </CardContent>
        </Card>
      </WorkbenchSpecimen>
      <WorkbenchSpecimen label="loading" width="full">
        <Card>
          <CardHeader>
            <Skeleton class="h-5 w-2/3" />
            <Skeleton class="h-4 w-1/2" />
          </CardHeader>
          <CardContent>
            <div class="wb-stack">
              <Skeleton class="h-4 w-full" />
              <Skeleton class="h-4 w-full" />
              <Skeleton class="h-4 w-3/4" />
            </div>
          </CardContent>
        </Card>
      </WorkbenchSpecimen>
    </div>
  </WorkbenchStory>

  <WorkbenchStory
    id="separator"
    title="Separator"
    note="Horizontal and vertical rules, including the decorative form used between inline actions."
  >
    <div class="wb-grid">
      <WorkbenchSpecimen label="horizontal" width="full">
        <div class="wb-stack">
          <p>Розділ вище</p>
          <Separator />
          <p>Розділ нижче</p>
        </div>
      </WorkbenchSpecimen>
      <WorkbenchSpecimen label="vertical" width="full">
        <div class="wb-inline-rule">
          <span>Новини</span>
          <Separator orientation="vertical" />
          <span>Оголошення</span>
          <Separator orientation="vertical" />
          <span>Події</span>
        </div>
      </WorkbenchSpecimen>
    </div>
  </WorkbenchStory>

  <WorkbenchStory
    id="skeleton"
    title="Skeleton"
    note="Loading placeholders at the shapes the pages actually use: lines, avatars, media boxes and table rows."
  >
    <div class="wb-grid">
      <WorkbenchSpecimen label="text lines" width="full">
        <div class="wb-stack">
          <Skeleton class="h-4 w-full" />
          <Skeleton class="h-4 w-11/12" />
          <Skeleton class="h-4 w-2/3" />
        </div>
      </WorkbenchSpecimen>
      <WorkbenchSpecimen label="media + meta" width="full">
        <div class="wb-stack">
          <Skeleton class="h-32 w-full" />
          <Skeleton class="h-4 w-1/3" />
        </div>
      </WorkbenchSpecimen>
      <WorkbenchSpecimen label="avatar row" width="full">
        <div class="wb-row">
          <Skeleton class="size-10 rounded-full" />
          <div class="wb-stack grow">
            <Skeleton class="h-4 w-1/2" />
            <Skeleton class="h-3 w-1/3" />
          </div>
        </div>
      </WorkbenchSpecimen>
    </div>
  </WorkbenchStory>

  <WorkbenchStory
    id="range-calendar"
    title="RangeCalendar"
    note="Standalone month grid with Ukrainian weekday abbreviations. The stepper must not collide with the caption and the selected range must read as one continuous band."
  >
    <div class="wb-row wb-row--top">
      <WorkbenchSpecimen label="range selected">
        <div class="wb-calendar-frame">
          <RangeCalendar v-model="selectedRange" locale="uk-UA" />
        </div>
      </WorkbenchSpecimen>
      <WorkbenchSpecimen label="nothing selected">
        <div class="wb-calendar-frame">
          <RangeCalendar v-model="emptyCalendar" locale="uk-UA" />
        </div>
      </WorkbenchSpecimen>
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

.wb-row--top {
  gap: var(--dv-space-5);
  align-items: start;
}

/* The frame paints its own light surface, so on the inverse band it restores
   the light-surface ink the way the design system's own surfaces do. */
.dv-band.is-inverse .wb-calendar-frame {
  color: var(--dv-neutral-900);
  --dv-text: var(--dv-neutral-800);
  --dv-text-muted: var(--dv-neutral-500);
  --dv-text-subtle: var(--dv-neutral-600);
}

.wb-stack {
  display: flex;
  min-width: 0;
  flex: 1;
  flex-direction: column;
  gap: var(--dv-space-2);
}

.wb-inline-rule {
  display: flex;
  gap: var(--dv-space-3);
  align-items: center;
  height: 1.5rem;
  font-size: var(--dv-text-sm);
}

.wb-calendar-frame {
  padding: var(--dv-space-3);
  background: var(--dv-surface);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: var(--dv-radius-sm);
  box-shadow: var(--dv-shadow-sm);
}
</style>
