<script setup lang="ts">
export type ProfileDataColumn = {
  readonly key: string
  readonly label: string
  readonly numeric?: boolean
}

export type ProfileDataRow = {
  readonly id: string
  readonly values: Readonly<Record<string, string>>
}

defineProps<{
  readonly caption: string
  readonly columns: readonly ProfileDataColumn[]
  readonly rows: readonly ProfileDataRow[]
}>()
</script>

<template>
  <div class="profile-table-wrap" tabindex="0">
    <table>
      <caption>
        {{ caption }}
      </caption>
      <thead>
        <tr>
          <th
            v-for="column in columns"
            :key="column.key"
            scope="col"
            :class="{ numeric: column.numeric }"
          >
            {{ column.label }}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="row.id">
          <td
            v-for="(column, index) in columns"
            :key="column.key"
            :class="{ numeric: column.numeric }"
          >
            <strong v-if="index === 0">
              {{ row.values[column.key] ?? '—' }}
            </strong>
            <template v-else>
              {{ row.values[column.key] ?? '—' }}
            </template>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
.profile-table-wrap {
  max-width: 100%;
  overflow-x: auto;
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: var(--dv-radius-md);
}


table {
  width: 100%;
  min-width: 520px;
  border-collapse: collapse;
  background: var(--dv-surface);
  border-radius: var(--dv-radius-md);
}

caption {
  padding: var(--dv-space-3) var(--dv-space-4);
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-wide);
  text-align: left;
  text-transform: uppercase;
}

th,
td {
  padding: var(--dv-space-3) var(--dv-space-4);
  border-top: var(--dv-border-width) solid var(--dv-border);
  text-align: left;
  vertical-align: top;
}

th {
  color: var(--dv-text-muted);
  background: var(--dv-surface);
  font-size: var(--dv-text-2xs);
  letter-spacing: var(--dv-tracking-wide);
  text-transform: uppercase;
}

td {
  color: var(--dv-text);
  font-size: var(--dv-text-sm);
}

.numeric {
  font-variant-numeric: tabular-nums;
  text-align: right;
}

/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
</style>
