<script setup lang="ts">
/*
 * Buttons and badges: the full variant x size matrix rather than a
 * representative sample, because the sizes are where the kit and the DOSVIT
 * type scale disagree — an icon-only button that is not square, or a small
 * button whose label sits off-centre, only shows up next to its siblings.
 */
import { Badge } from '@dosvit/ui/components/badge'
import { Button } from '@dosvit/ui/components/button'
import WorkbenchSpecimen from '../WorkbenchSpecimen.vue'
import WorkbenchStory from '../WorkbenchStory.vue'

const variants = [
  'default',
  'secondary',
  'outline',
  'ghost',
  'destructive',
  'link',
] as const
const sizes = ['xs', 'sm', 'default', 'lg'] as const
const iconSizes = ['icon-xs', 'icon-sm', 'icon', 'icon-lg'] as const
const badgeVariants = [
  'default',
  'secondary',
  'outline',
  'destructive',
] as const
</script>

<template>
  <WorkbenchStory
    id="button"
    title="Button"
    note="Every variant at every size, plus disabled, icon-leading, icon-trailing, icon-only and link-as-button. Icon-only buttons must stay square; labelled buttons must keep one baseline across a row."
  >
    <WorkbenchSpecimen
      v-for="variant in variants"
      :key="variant"
      :label="variant"
      width="full"
    >
      <div class="wb-row">
        <Button v-for="size in sizes" :key="size" :variant="variant" :size="size">
          Подати заяву
        </Button>
        <Button :variant="variant" disabled>Вимкнено</Button>
        <Button :variant="variant">
          <Icon name="lucide:plus" aria-hidden="true" />
          З іконкою
        </Button>
        <Button :variant="variant">
          Далі
          <Icon name="lucide:arrow-right" aria-hidden="true" />
        </Button>
      </div>
    </WorkbenchSpecimen>

    <WorkbenchSpecimen label="icon only" hint="must render square" width="full">
      <div class="wb-row">
        <template v-for="variant in variants" :key="variant">
          <Button
            v-for="size in iconSizes"
            :key="size"
            :variant="variant"
            :size="size"
            aria-label="Пошук"
          >
            <Icon name="lucide:search" aria-hidden="true" />
          </Button>
        </template>
      </div>
    </WorkbenchSpecimen>

    <WorkbenchSpecimen
      label="as-child"
      hint="anchor rendered with button styling"
      width="full"
    >
      <div class="wb-row">
        <Button as-child>
          <a href="#button">Посилання-кнопка</a>
        </Button>
        <Button as-child variant="outline">
          <a href="#button">
            <Icon name="lucide:download" aria-hidden="true" />
            Завантажити
          </a>
        </Button>
      </div>
    </WorkbenchSpecimen>

    <WorkbenchSpecimen
      label="long label, default"
      hint="nowrap — overflows a narrow column"
      width="column"
    >
      <Button class="w-full">
        Замовити витяг з реєстру територіальної громади
      </Button>
    </WorkbenchSpecimen>

    <WorkbenchSpecimen
      label="long label, wrapping"
      hint="the form to use when a label can be long"
      width="column"
    >
      <Button class="h-auto w-full py-2 whitespace-normal">
        Замовити витяг з реєстру територіальної громади
      </Button>
    </WorkbenchSpecimen>
  </WorkbenchStory>

  <WorkbenchStory
    id="badge"
    title="Badge"
    note="Status pills. The numeric and icon forms have to keep the pill circular-ended at every content length."
  >
    <WorkbenchSpecimen label="variants" width="full">
      <div class="wb-row">
        <Badge v-for="variant in badgeVariants" :key="variant" :variant="variant">
          {{ variant }}
        </Badge>
      </div>
    </WorkbenchSpecimen>
    <WorkbenchSpecimen label="content lengths" width="full">
      <div class="wb-row">
        <Badge>1</Badge>
        <Badge>24</Badge>
        <Badge>1 248</Badge>
        <Badge variant="secondary">Розглядається</Badge>
        <Badge variant="outline">
          <Icon name="lucide:check" aria-hidden="true" />
          Опубліковано
        </Badge>
        <Badge variant="destructive">
          <Icon name="lucide:triangle-alert" aria-hidden="true" />
          Прострочено
        </Badge>
      </div>
    </WorkbenchSpecimen>
  </WorkbenchStory>
</template>

<style scoped>
.wb-row {
  display: flex;
  flex-wrap: wrap;
  gap: var(--dv-space-3);
  align-items: center;
}
</style>
