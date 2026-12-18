<script setup lang="ts">
defineProps<{ readonly html: string }>()
</script>

<template>
  <!-- HTML is sanitized by the Survey server before it reaches this renderer. -->
  <div class="dv-prose" v-html="html" />
</template>

