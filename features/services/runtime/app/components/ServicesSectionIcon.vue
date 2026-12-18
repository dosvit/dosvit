<script setup lang="ts">
import type { ServiceSectionPresentation } from '@dosvit/contracts/services'
import { computed } from 'vue'
import icon1Url from '../assets/1.svg?url'
import icon2Url from '../assets/2.svg?url'
import icon3Url from '../assets/3.svg?url'
import icon4Url from '../assets/4.svg?url'
import icon5Url from '../assets/5.svg?url'
import icon6Url from '../assets/6.svg?url'
import icon7Url from '../assets/7.svg?url'
import icon8Url from '../assets/8.svg?url'
import icon9Url from '../assets/9.svg?url'
import icon10Url from '../assets/10.svg?url'
import icon11Url from '../assets/11.svg?url'
import icon12Url from '../assets/12.svg?url'
import icon13Url from '../assets/13.svg?url'
import icon14Url from '../assets/14.svg?url'
import icon15Url from '../assets/15.svg?url'

const props = withDefaults(
  defineProps<{
    iconKey: ServiceSectionPresentation['iconKey']
    size?: 'small' | 'medium' | 'large'
  }>(),
  { size: 'medium' },
)

const iconUrls = {
  1: icon1Url,
  2: icon2Url,
  3: icon3Url,
  4: icon4Url,
  5: icon5Url,
  6: icon6Url,
  7: icon7Url,
  8: icon8Url,
  9: icon9Url,
  10: icon10Url,
  11: icon11Url,
  12: icon12Url,
  13: icon13Url,
  14: icon14Url,
  15: icon15Url,
} as const

const source = computed(() => iconUrls[props.iconKey as keyof typeof iconUrls])
</script>

<template>
  <span
    class="service-icon"
    :class="`service-icon--${size}`"
    aria-hidden="true"
  >
    <img :src="source" alt="" />
  </span>
</template>

<style scoped>
.service-icon {
  display: inline-grid;
  flex: 0 0 auto;
  place-items: center;
  overflow: hidden;
  background: linear-gradient(145deg, color-mix(in oklab, var(--dv-accent) 12%, transparent), transparent 52%),
    var(--dv-warning-soft);
  border: var(--dv-border-width) solid color-mix(in oklab, var(--dv-accent) 16%, transparent);
  border-radius: 50%;
}







.service-icon img {
  width: 72%;
  height: 72%;
  object-fit: contain;
}

/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
</style>
