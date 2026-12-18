<script setup lang="ts">
import type { LandingSection } from '@dosvit/contracts/landing'
import { computed, onErrorCaptured, ref } from 'vue'

import { landingContributionByKey } from '../../../contributions'
import type { LandingContributionComponents } from '../../landing-surface'

const props = withDefaults(
  defineProps<{
    section: LandingSection
    components: LandingContributionComponents
    /* Band background assigned by the composing page so the whole stack
       alternates; the contribution never picks its own tone. */
    tone?: string
  }>(),
  { tone: '' },
)

const failed = ref(false)
const component = computed(
  () => props.components[props.section.contributionKey],
)
const label = computed(
  () =>
    landingContributionByKey.get(props.section.contributionKey)?.label ??
    props.section.contributionKey,
)

onErrorCaptured(() => {
  failed.value = true
  return false
})
</script>

<template>
  <section
    v-if="failed || !component"
    class="dv-band"
    :class="tone"
    :data-contribution-key="section.contributionKey"
    role="status"
  >
    <div class="dv-band__inner">
      <div class="dv-notice is-warning">
        <div>
          <p class="dv-notice__title">{{ label }}</p>
          <p v-if="failed">
            Розділ тимчасово недоступний. Решта сторінки працює як звичайно.
          </p>
          <p v-else>
            Розділ ще не підключено до публічної сторінки громади.
          </p>
        </div>
      </div>
    </div>
  </section>
  <section
    v-else-if="component"
    class="dv-band"
    :class="tone"
    :data-contribution-key="section.contributionKey"
  >
    <div class="dv-band__inner">
      <component :is="component" :section-key="section.contributionKey" />
    </div>
  </section>
</template>
