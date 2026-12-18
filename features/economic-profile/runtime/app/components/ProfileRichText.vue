<script setup lang="ts">
defineProps<{
  /**
   * The public Economic Profile contract emits server-sanitized HTML only.
   * Raw importer or editor HTML must never be passed to this component.
   */
  readonly html: string
}>()
</script>

<template>
  <!-- eslint-disable-next-line vue/no-v-html -->
  <div class="dv-prose" v-html="html" />
</template>

