<script setup lang="ts">
defineProps<{
  /**
   * Services HTML is produced only by the server-side rich-text sanitizer.
   * This component is the single rendering boundary for that trusted DTO.
   */
  html: string
}>()
</script>

<template>
  <!-- eslint-disable-next-line vue/no-v-html -->
  <div class="dv-prose" v-html="html" />
</template>

