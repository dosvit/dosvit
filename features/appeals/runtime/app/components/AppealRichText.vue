<script setup lang="ts">
defineProps<{ html: string }>()
</script>

<template>
  <!-- Contract output is sanitized by the feature's server use case. -->
  <div class="dv-prose" v-html="html" />
</template>

