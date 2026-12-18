<script setup lang="ts">
import type {
  EconomicProfileCoreProjection,
  EconomicProfilePublicSection,
} from '@dosvit/contracts/economic-profile'
import { computed } from 'vue'

import {
  createEconomicProfileSectionPresentation,
  type EconomicProfilePresentationBlock,
} from '../../economic-profile-presentation'
import { economicProfileSectionLabels } from '../../economic-profile-view'
import ProfileAccordion from './ProfileAccordion.vue'
import ProfileBarChart from './ProfileBarChart.vue'
import ProfileDataTable from './ProfileDataTable.vue'
import ProfileMetricGrid from './ProfileMetricGrid.vue'
import ProfileRichText from './ProfileRichText.vue'

const props = defineProps<{
  readonly section: EconomicProfilePublicSection
  readonly core: EconomicProfileCoreProjection
  readonly open: boolean
}>()

const presentation = computed(() =>
  createEconomicProfileSectionPresentation(props.section, props.core),
)

function assetHref(
  block: Extract<EconomicProfilePresentationBlock, { kind: 'assets' }>,
  index: number,
): string | null {
  const asset = block.assets[index]
  return asset?.object.downloadUrl ?? asset?.object.imageUrl ?? null
}

function formatFileSize(sizeBytes: number): string {
  if (sizeBytes < 1_024) {
    return `${sizeBytes} Б`
  }
  if (sizeBytes < 1_048_576) {
    return `${Math.round(sizeBytes / 1_024)} КБ`
  }
  return `${new Intl.NumberFormat('uk-UA', {
    maximumFractionDigits: 1,
  }).format(sizeBytes / 1_048_576)} МБ`
}

function blockCountSummary(count: number): string {
  const remainder100 = count % 100
  const remainder10 = count % 10
  const noun =
    remainder100 >= 11 && remainder100 <= 14
      ? 'змістових блоків'
      : remainder10 === 1
        ? 'змістовий блок'
        : remainder10 >= 2 && remainder10 <= 4
          ? 'змістові блоки'
          : 'змістових блоків'
  return `${count} ${noun}`
}
</script>

<template>
  <ProfileAccordion
    :id="section.anchor"
    :title="economicProfileSectionLabels[section.key]"
    :open="open"
    :level="1"
    :summary="blockCountSummary(presentation.blocks.length)"
  >
    <p v-if="presentation.blocks.length === 0" class="dv-empty">
      У цій секції поки немає даних для публічного показу.
    </p>

    <ProfileAccordion
      v-for="(block, blockIndex) in presentation.blocks"
      :id="`${section.anchor}--${block.id}`"
      :key="block.id"
      :title="block.title"
      :open="blockIndex === 0"
      :level="2"
    >
      <ProfileMetricGrid
        v-if="block.kind === 'metrics'"
        :metrics="block.metrics"
      />

      <ProfileRichText
        v-else-if="block.kind === 'rich'"
        :html="block.html"
      />

      <ProfileDataTable
        v-else-if="block.kind === 'table'"
        :caption="block.title"
        :columns="block.columns"
        :rows="block.rows"
      />

      <ProfileBarChart
        v-else-if="block.kind === 'bars'"
        :title="block.title"
        :items="block.items"
        :unit="block.unit"
      />

      <ol v-else-if="block.kind === 'list'" class="profile-section__list">
        <li v-for="item in block.items" :key="item.id">
          <article>
            <h4>{{ item.title }}</h4>
            <p v-if="item.meta">{{ item.meta }}</p>
            <ProfileRichText v-if="item.html" :html="item.html" />
            <div v-if="item.assets?.length" class="dv-gallery profile-section__gallery">
              <figure v-for="asset in item.assets" :key="asset.id">
                <img
                  v-if="asset.object.imageUrl"
                  :src="asset.object.imageUrl"
                  :alt="asset.alt ?? ''"
                  loading="lazy"
                />
                <figcaption v-if="asset.caption">
                  {{ asset.caption }}
                </figcaption>
              </figure>
            </div>
          </article>

          <ProfileAccordion
            v-for="child in item.children"
            :id="`${section.anchor}--${block.id}--${child.id}`"
            :key="child.id"
            :title="child.title"
            :level="3"
          >
            <ProfileRichText v-if="child.html" :html="child.html" />
            <p v-else class="dv-empty">
              Опис для цієї тактичної цілі ще не додано.
            </p>
          </ProfileAccordion>
        </li>
      </ol>

      <ul v-else class="profile-section__assets">
        <li v-for="(asset, assetIndex) in block.assets" :key="asset.id">
          <img
            v-if="asset.object.imageUrl"
            :src="asset.object.imageUrl"
            :alt="asset.alt ?? ''"
            loading="lazy"
          />
          <div>
            <strong>{{ asset.caption ?? asset.object.originalName }}</strong>
            <span>
              {{ asset.object.mediaType }} ·
              {{ formatFileSize(asset.object.sizeBytes) }}
            </span>
          </div>
          <a
            v-if="assetHref(block, assetIndex)"
            :href="assetHref(block, assetIndex) ?? undefined"
            target="_blank"
            rel="noopener noreferrer"
          >
            Відкрити
            <span aria-hidden="true"><Icon name="lucide:external-link" /></span>
          </a>
        </li>
      </ul>
    </ProfileAccordion>
  </ProfileAccordion>
</template>

<style scoped>

.profile-section__list,
.profile-section__assets {
  display: grid;
  gap: var(--dv-space-3);
  margin: 0;
  padding: 0;
  list-style: none;
}

.profile-section__list > li {
  padding: var(--dv-space-5);
  border-left: 4px solid var(--dv-accent);
  background: var(--dv-surface);
  border-radius: var(--dv-radius-md);
}

.profile-section__list article {
  display: grid;
  gap: var(--dv-space-2);
}

.profile-section__list h4,
.profile-section__list p {
  margin: 0;
}

.profile-section__list h4 {
  font-size: var(--dv-text-md);
  line-height: var(--dv-leading-snug);
}

.profile-section__list article > p {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
  line-height: var(--dv-leading-normal);
}

.profile-section__gallery {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: var(--dv-space-2);
  margin-top: var(--dv-space-2);
}

.profile-section__gallery figure {
  margin: 0;
}

.profile-section__gallery img {
  display: block;
  width: 100%;
  aspect-ratio: 4 / 3;
  object-fit: cover;
}

.profile-section__gallery figcaption {
  padding-top: var(--dv-space-2);
  color: var(--dv-text-muted);
  font-size: var(--dv-text-2xs);
  line-height: var(--dv-leading-snug);
}

.profile-section__list :deep(.profile-accordion--level-3) {
  margin-top: var(--dv-space-3);
}

.profile-section__assets > li {
  display: grid;
  grid-template-columns: 84px minmax(0, 1fr) auto;
  gap: var(--dv-space-4);
  align-items: center;
  min-height: 84px;
  padding: var(--dv-space-3);
  border: var(--dv-border-width) solid var(--dv-border);
  background: var(--dv-surface);
  border-radius: var(--dv-radius-md);
}

.profile-section__assets img {
  width: 84px;
  height: 62px;
  object-fit: cover;
}

.profile-section__assets div {
  display: grid;
  gap: var(--dv-space-1);
  min-width: 0;
}

.profile-section__assets strong {
  overflow-wrap: anywhere;
  font-size: var(--dv-text-sm);
}

.profile-section__assets div span {
  /* MIME types have no break opportunity of their own. */
  overflow-wrap: anywhere;
  color: var(--dv-text-muted);
  font-size: var(--dv-text-2xs);
}

.profile-section__assets a {
  padding: var(--dv-space-2) var(--dv-space-3);
  color: var(--dv-accent);
  border: var(--dv-border-width) solid currentColor;
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  text-decoration: none;
}


@media (max-width: 620px) {
  .profile-section__assets > li {
    grid-template-columns: 64px minmax(0, 1fr);
  }

  .profile-section__assets img {
    width: 64px;
    height: 54px;
  }

  .profile-section__assets a {
    grid-column: 1 / -1;
    justify-self: start;
  }
}

/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
</style>
