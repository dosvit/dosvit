<script setup lang="ts">
defineProps<{ readonly html: string }>()
</script>

<template>
  <!-- HTML is produced by the server-side shared rich-text sanitizer. -->
  <div class="dv-prose" v-html="html" />
</template>

