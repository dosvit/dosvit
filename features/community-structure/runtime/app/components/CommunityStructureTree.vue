<script setup lang="ts">
import type { CommunityStructureTreeNode } from '@dosvit/contracts/community-structure'

defineOptions({ name: 'CommunityStructureTree' })

defineProps<{
  nodes: readonly CommunityStructureTreeNode[]
  depth?: number
}>()
</script>

<template>
  <ul class="structure-tree" :data-depth="depth ?? 0">
    <li v-for="node in nodes" :key="node.unit.id">
      <NuxtLink
        class="structure-tree__unit"
        :class="`structure-tree__unit--${node.unit.kind}`"
        :to="`/cc-structure/unit/${node.unit.slug}`"
      >
        <span class="structure-tree__mark" aria-hidden="true">
          <Icon :name="node.unit.kind === 'person' ? 'lucide:user-round' : 'lucide:building-2'" />
        </span>
        <span class="structure-tree__copy">
          <strong>{{ node.unit.label }}</strong>
          <small v-if="node.unit.position">{{ node.unit.position }}</small>
          <em v-if="node.unit.departureLabel">
            {{ node.unit.departureLabel }}
          </em>
        </span>
        <span class="structure-tree__arrow" aria-hidden="true"><Icon name="lucide:arrow-up-right" /></span>
      </NuxtLink>

      <CommunityStructureTree
        v-if="node.children.length"
        :nodes="node.children"
        :depth="(depth ?? 0) + 1"
      />
    </li>
  </ul>
</template>

<style scoped>
.structure-tree {
  display: grid;
  gap: var(--dv-space-3);
  padding: 0;
  margin: 0;
  list-style: none;
}

/*
 * Nested levels are indented behind a dotted spine so the hierarchy is
 * readable without relying on indentation alone at narrow widths.
 */
.structure-tree[data-depth]:not([data-depth="0"]) {
  position: relative;
  padding-left: var(--dv-space-6);
  margin: var(--dv-space-3) 0 var(--dv-space-1) var(--dv-space-8);
}

.structure-tree[data-depth]:not([data-depth="0"])::before {
  position: absolute;
  inset: 0 auto 0 0;
  width: 1px;
  background: repeating-linear-gradient(
    to bottom,
    var(--dv-border-strong) 0 4px,
    transparent 4px 9px
  );
  content: "";
}

.structure-tree__unit {
  display: grid;
  gap: var(--dv-space-4);
  align-items: center;
  grid-template-columns: auto minmax(0, 1fr) auto;
  padding: var(--dv-space-3) var(--dv-space-4);
  color: var(--dv-text);
  background: var(--dv-surface);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: var(--dv-radius-sm);
  text-decoration: none;
  transition:
    border-color var(--dv-duration-base) var(--dv-ease),
    box-shadow var(--dv-duration-base) var(--dv-ease);
}

/* Departments read as containers, people as records inside them. */
.structure-tree__unit--department {
  background: var(--dv-surface-sunken);
}

.structure-tree__unit:hover {
  color: var(--dv-text);
  border-color: var(--dv-accent);
  box-shadow: var(--dv-shadow-sm);
}

.structure-tree__mark {
  display: grid;
  width: 2.5rem;
  height: 2.5rem;
  place-items: center;
  color: var(--dv-accent);
  background: var(--dv-accent-soft);
  border-radius: var(--dv-radius-pill);
  font-size: var(--dv-text-lg);
}

.structure-tree__copy {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.structure-tree__copy strong {
  overflow: hidden;
  font-size: var(--dv-text-md);
  line-height: var(--dv-leading-snug);
  text-overflow: ellipsis;
}

.structure-tree__copy small {
  color: var(--dv-text-subtle);
  font-size: var(--dv-text-sm);
}

.structure-tree__copy em {
  color: var(--dv-warning);
  font-size: var(--dv-text-xs);
  font-style: normal;
  font-weight: var(--dv-weight-semibold);
}

.structure-tree__arrow {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-md);
}

.structure-tree__unit:hover .structure-tree__arrow {
  color: var(--dv-accent);
}

@media (max-width: 560px) {
  .structure-tree[data-depth]:not([data-depth="0"]) {
    margin-left: var(--dv-space-4);
    padding-left: var(--dv-space-4);
  }
}
</style>
