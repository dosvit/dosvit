<script setup lang="ts">
/*
 * Overlays. These are the specimens that have to be opened to be judged, so
 * each one is also left open by default in a second cell — a popover that is
 * only ever proven closed is not proven at all.
 */
import { Button } from '@dosvit/ui/components/button'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from '@dosvit/ui/components/command'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogScrollContent,
  DialogTitle,
  DialogTrigger,
} from '@dosvit/ui/components/dialog'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@dosvit/ui/components/popover'
import { ref } from 'vue'
import WorkbenchSpecimen from '../WorkbenchSpecimen.vue'
import WorkbenchStory from '../WorkbenchStory.vue'

const pinnedPopover = ref(true)
const commandValue = ref('')
const departments = [
  'Відділ звернень громадян',
  'Управління освіти',
  'Управління культури і туризму',
  'Служба у справах дітей',
  'Центр надання адміністративних послуг',
]
</script>

<template>
  <WorkbenchStory
    id="popover"
    title="Popover"
    note="Anchored panel. The pinned specimen stays open so its padding, border and shadow can be compared against the surrounding surface without a click."
  >
    <div class="wb-row">
      <WorkbenchSpecimen label="closed">
        <Popover>
          <PopoverTrigger as-child>
            <Button variant="outline">Відкрити довідку</Button>
          </PopoverTrigger>
          <PopoverContent class="wb-popover">
            <h3 class="wb-popover__title">Як подати звернення</h3>
            <p class="wb-popover__text">
              Заповніть форму та підпишіть її електронним підписом. Відповідь
              надійде протягом 30 календарних днів.
            </p>
          </PopoverContent>
        </Popover>
      </WorkbenchSpecimen>

      <WorkbenchSpecimen label="pinned open" hint="renders on load">
        <Popover v-model:open="pinnedPopover">
          <PopoverTrigger as-child>
            <Button variant="outline">Закріплений</Button>
          </PopoverTrigger>
          <PopoverContent class="wb-popover" align="start">
            <h3 class="wb-popover__title">Строк розгляду</h3>
            <p class="wb-popover__text">30 календарних днів.</p>
          </PopoverContent>
        </Popover>
      </WorkbenchSpecimen>
    </div>
  </WorkbenchStory>

  <WorkbenchStory
    id="command"
    title="Command"
    note="Filterable list used inside the facet pickers. The search row is the part that broke before: an over-tall input inside a shorter wrapper had its focus outline clipped into two stray vertical bars."
  >
    <WorkbenchSpecimen
      label="inline"
      hint="autofocused search row"
      width="column"
    >
      <div class="wb-command-frame">
        <Command v-model="commandValue">
          <CommandInput placeholder="Почніть вводити назву…" />
          <CommandEmpty>Нічого не знайдено</CommandEmpty>
          <CommandList aria-label="Підрозділи">
            <CommandGroup>
              <CommandItem
                v-for="department in departments"
                :key="department"
                :value="department"
              >
                {{ department }}
              </CommandItem>
            </CommandGroup>
            <CommandSeparator />
            <CommandGroup>
              <CommandItem value="all">
                Усі підрозділи
                <CommandShortcut>Alt+A</CommandShortcut>
              </CommandItem>
              <CommandItem value="disabled" disabled>
                Архівні підрозділи
              </CommandItem>
            </CommandGroup>
          </CommandList>
        </Command>
      </div>
    </WorkbenchSpecimen>
  </WorkbenchStory>

  <WorkbenchStory
    id="dialog"
    title="Dialog"
    note="Modal with a header, body and footer, plus the scrolling variant used for long legal text."
  >
    <div class="wb-row">
      <WorkbenchSpecimen label="standard">
        <Dialog>
          <DialogTrigger as-child>
            <Button>Підтвердити підписання</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Підписати петицію?</DialogTitle>
              <DialogDescription>
                Ваш підпис буде опубліковано разом з іменем. Скасувати підпис
                після публікації неможливо.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <DialogClose as-child>
                <Button variant="outline">Скасувати</Button>
              </DialogClose>
              <DialogClose as-child>
                <Button>Підписати</Button>
              </DialogClose>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </WorkbenchSpecimen>

      <WorkbenchSpecimen label="scrolling body">
        <Dialog>
          <DialogTrigger as-child>
            <Button variant="outline">Умови використання</Button>
          </DialogTrigger>
          <DialogScrollContent>
            <DialogHeader>
              <DialogTitle>Умови використання</DialogTitle>
              <DialogDescription>
                Витяг з регламенту роботи електронної системи звернень.
              </DialogDescription>
            </DialogHeader>
            <div class="dv-prose">
              <p v-for="index in 12" :key="index">
                {{ index }}. Звернення розглядається у порядку, визначеному
                Законом України «Про звернення громадян». Строк розгляду не може
                перевищувати тридцяти календарних днів від дня реєстрації.
              </p>
            </div>
          </DialogScrollContent>
        </Dialog>
      </WorkbenchSpecimen>
    </div>
  </WorkbenchStory>
</template>

<style scoped>
.wb-row {
  display: flex;
  flex-wrap: wrap;
  gap: var(--dv-space-8) var(--dv-space-5);
  align-items: start;
}

.wb-popover {
  display: flex;
  flex-direction: column;
  gap: var(--dv-space-2);
  max-width: 20rem;
}

.wb-popover__title {
  font-size: var(--dv-text-sm);
  font-weight: var(--dv-weight-semibold);
}

.wb-popover__text {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-sm);
}

/* The command list normally lives inside a popover, so it is framed here to
   show the border and radius it actually ships with. */
.wb-command-frame {
  overflow: hidden;
  color: var(--dv-text-strong);
  background: var(--dv-surface);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: var(--dv-radius-sm);
  box-shadow: var(--dv-shadow-sm);
}
</style>
