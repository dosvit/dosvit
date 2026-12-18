<script setup lang="ts">
import type { LandingPage } from '@dosvit/contracts/landing'
import { computed, ref } from 'vue'

import type { LandingSurfaceBindings } from '../../landing-surface'
import LandingContributionSurface from './LandingContributionSurface.vue'

const props = defineProps<{
  page: LandingPage
  bindings: LandingSurfaceBindings
}>()

const activeGalleryIndex = ref(0)
const activeGalleryItem = computed(() => {
  if (props.page.gallery.length === 0) {
    return null
  }
  return (
    props.page.gallery[activeGalleryIndex.value % props.page.gallery.length] ??
    null
  )
})
const heroImage = computed(() => {
  if (props.page.appearance.coverMode === 'slider') {
    return activeGalleryItem.value?.object ?? props.page.appearance.cover
  }
  return props.page.appearance.cover
})

const identityOnCover = computed(
  () => props.page.appearance.identitySurface === 'cover',
)

/*
 * Informers sit on the cover only when there is a cover to sit on and an
 * identity block to sit under. Otherwise they fall back to their own band,
 * where they still read as one comparable set of figures.
 */
const informersOnCover = computed(
  () =>
    props.page.informers.length > 0 &&
    props.page.appearance.informersSurface === 'cover' &&
    Boolean(heroImage.value) &&
    identityOnCover.value,
)

const shortcuts = computed(() =>
  props.page.shortcuts.flatMap((shortcut) => {
    const presentation = props.bindings.shortcuts[shortcut.featureKey]
    return presentation?.isEnabled ? [{ ...shortcut, presentation }] : []
  }),
)

const youtubeEmbedUrl = computed(() =>
  props.page.appearance.youtubeVideoId
    ? `https://www.youtube-nocookie.com/embed/${props.page.appearance.youtubeVideoId}`
    : null,
)

const showVideo = computed(
  () => props.page.appearance.coverMode === 'video' && youtubeEmbedUrl.value,
)

const showWelcome = computed(
  () =>
    props.page.appearance.welcomeEnabled &&
    Boolean(props.page.appearance.welcomeText),
)

const showShortcuts = computed(() => shortcuts.value.length >= 3)

/*
 * Alternating white and sunken bands are what give the page its rhythm, so
 * the parity has to be counted across every band actually rendered rather
 * than per-component. Bands before the contributions are counted here; each
 * contribution then takes the next slot in the same sequence.
 */
const bandsBeforeContributions = computed(
  () =>
    (identityOnCover.value ? 0 : 1) +
    (props.page.informers.length > 0 && !informersOnCover.value ? 1 : 0) +
    (showVideo.value ? 1 : 0) +
    (showWelcome.value ? 1 : 0) +
    (showShortcuts.value ? 1 : 0),
)

const bandTone = (index: number): string => (index % 2 === 1 ? 'is-sunken' : '')

const partnerFallbacks = ref(new Set<string>())

const markPartnerLogoFailed = (id: string): void => {
  partnerFallbacks.value = new Set(partnerFallbacks.value).add(id)
}

const moveGallery = (direction: -1 | 1): void => {
  const length = props.page.gallery.length
  if (length < 2) {
    return
  }
  activeGalleryIndex.value =
    (activeGalleryIndex.value + direction + length) % length
}
</script>

<template>
  <main class="landing-page">
    <section
      class="dv-hero"
      :class="[
        `is-${page.appearance.emblemAlignment}`,
        { 'has-cover': Boolean(heroImage) },
      ]"
    >
      <img
        v-if="heroImage"
        class="dv-hero__media"
        :src="heroImage.imageUrl"
        alt=""
        aria-hidden="true"
      />
      <div class="dv-hero__scrim" aria-hidden="true" />

      <div class="dv-hero__inner">
        <div v-if="identityOnCover" class="dv-hero__row">
          <div class="dv-hero__identity">
            <img
              v-if="
                bindings.municipality.logoUrl &&
                page.appearance.emblemSize !== 'hidden'
              "
              class="dv-hero__emblem"
              :class="`is-${page.appearance.emblemSize}`"
              :src="bindings.municipality.logoUrl"
              alt=""
            />
            <div class="dv-hero__text">
              <p v-if="bindings.municipality.region" class="dv-hero__eyebrow">
                {{ bindings.municipality.region }}
              </p>
              <h1
                class="dv-hero__title"
                :class="`is-${page.appearance.titleSize}`"
              >
                {{ bindings.municipality.name }}
              </h1>
            </div>
          </div>

          <a
            v-if="page.communityHead"
            class="dv-hero__panel landing-head"
            :href="page.communityHead.profilePath"
          >
            <img
              v-if="page.communityHead.photoUrl"
              :src="page.communityHead.photoUrl"
              :alt="page.communityHead.name"
            />
            <span>
              <small>{{ page.communityHead.position }}</small>
              <strong>{{ page.communityHead.name }}</strong>
            </span>
            <b aria-hidden="true">
              <Icon name="lucide:arrow-right" />
            </b>
          </a>
        </div>

        <div
          v-if="
            page.appearance.coverMode === 'slider' && page.gallery.length > 1
          "
          class="dv-hero__controls"
        >
          <button
            type="button"
            aria-label="Попереднє зображення"
            @click="moveGallery(-1)"
          >
            <Icon name="lucide:arrow-left" aria-hidden="true" />
          </button>
          <span aria-live="polite">
            {{ activeGalleryIndex + 1 }} / {{ page.gallery.length }}
          </span>
          <button
            type="button"
            aria-label="Наступне зображення"
            @click="moveGallery(1)"
          >
            <Icon name="lucide:arrow-right" aria-hidden="true" />
          </button>
        </div>

        <!--
          Key figures across the foot of the cover: the recognisable legacy
          population / area / notice bar.
        -->
        <div v-if="informersOnCover" class="dv-hero__strip">
          <article
            v-for="informer in page.informers"
            :key="informer.id"
            class="dv-hero__figure"
          >
            <strong class="dv-hero__figure-value">{{ informer.value }}</strong>
            <h2 class="dv-hero__figure-label">{{ informer.title }}</h2>
            <p v-if="informer.description" class="dv-hero__figure-note">
              {{ informer.description }}
            </p>
          </article>
        </div>
      </div>
    </section>

    <section v-if="!identityOnCover" class="dv-band">
      <div class="dv-band__inner landing-identity-band">
        <div class="dv-hero__identity landing-identity-band__identity">
          <img
            v-if="
              bindings.municipality.logoUrl &&
              page.appearance.emblemSize !== 'hidden'
            "
            class="dv-hero__emblem"
            :class="`is-${page.appearance.emblemSize}`"
            :src="bindings.municipality.logoUrl"
            alt=""
          />
          <div class="dv-hero__text">
            <p v-if="bindings.municipality.region" class="dv-eyebrow">
              {{ bindings.municipality.region }}
            </p>
            <h1
              class="dv-hero__title"
              :class="`is-${page.appearance.titleSize}`"
            >
              {{ bindings.municipality.name }}
            </h1>
          </div>
        </div>

        <a
          v-if="page.communityHead"
          class="landing-head landing-head--plain"
          :href="page.communityHead.profilePath"
        >
          <img
            v-if="page.communityHead.photoUrl"
            :src="page.communityHead.photoUrl"
            :alt="page.communityHead.name"
          />
          <span>
            <small>{{ page.communityHead.position }}</small>
            <strong>{{ page.communityHead.name }}</strong>
          </span>
          <b aria-hidden="true">
            <Icon name="lucide:arrow-right" />
          </b>
        </a>
      </div>
    </section>

    <section
      v-if="page.informers.length && !informersOnCover"
      class="dv-band"
      :class="bandTone(identityOnCover ? 0 : 1)"
    >
      <div class="dv-band__inner">
        <div
          class="landing-informers"
          :class="[
            `is-${page.appearance.informerSize}`,
            { 'is-plain': !page.appearance.informerCardsHaveBackground },
          ]"
        >
          <article
            v-for="informer in page.informers"
            :key="informer.id"
            class="dv-metric"
          >
            <strong class="dv-metric__value">{{ informer.value }}</strong>
            <h2 class="dv-metric__label">{{ informer.title }}</h2>
            <p v-if="informer.description" class="dv-metric__note">
              {{ informer.description }}
            </p>
          </article>
        </div>
      </div>
    </section>

    <section
      v-if="showVideo"
      class="dv-band"
      :class="
        bandTone(
          (identityOnCover ? 0 : 1) +
            (page.informers.length && !informersOnCover ? 1 : 0),
        )
      "
    >
      <div class="dv-band__inner">
        <iframe
          class="landing-video"
          :src="youtubeEmbedUrl ?? undefined"
          title="Відео про громаду"
          loading="lazy"
          allow="accelerometer; autoplay; encrypted-media; picture-in-picture"
          allowfullscreen
          referrerpolicy="strict-origin-when-cross-origin"
        />
      </div>
    </section>

    <section
      v-if="showWelcome"
      class="dv-band"
      :class="
        bandTone(
          (identityOnCover ? 0 : 1) +
            (page.informers.length && !informersOnCover ? 1 : 0) +
            (showVideo ? 1 : 0),
        )
      "
    >
      <div class="dv-band__inner">
        <p class="dv-eyebrow">Ласкаво просимо</p>
        <p class="landing-welcome">{{ page.appearance.welcomeText }}</p>
      </div>
    </section>

    <!--
      Service tiles. These are the primary task entry points of the page, so
      they get the accent fill and sit above every editorial section.
    -->
    <section
      v-if="showShortcuts"
      class="dv-band"
      :class="bandTone(bandsBeforeContributions - 1)"
    >
      <div class="dv-band__inner">
        <header class="dv-section-header">
          <div>
            <p class="dv-eyebrow">Швидкий доступ</p>
            <h2 class="dv-section-header__title">Розділи громади</h2>
          </div>
        </header>
        <nav
          class="dv-tiles"
          :class="`is-${page.appearance.shortcutSize}`"
          aria-label="Швидкий доступ до розділів"
        >
          <a
            v-for="shortcut in shortcuts"
            :key="shortcut.id"
            class="dv-tile"
            :class="{
              'is-wide': page.appearance.shortcutShape === 'rectangular',
            }"
            :href="shortcut.presentation.path"
          >
            <span class="dv-tile__icon" aria-hidden="true">
              <Icon
                :name="shortcut.presentation.icon ?? 'lucide:arrow-up-right'"
              />
            </span>
            <strong class="dv-tile__label">
              {{ shortcut.presentation.label }}
            </strong>
          </a>
        </nav>
      </div>
    </section>

    <LandingContributionSurface
      v-for="(section, index) in page.sections"
      :key="section.id"
      :section="section"
      :components="bindings.contributions"
      :tone="bandTone(bandsBeforeContributions + index)"
    />

    <section
      v-if="page.partners.length"
      class="dv-band"
      :class="bandTone(bandsBeforeContributions + page.sections.length)"
    >
      <div class="dv-band__inner">
        <header class="dv-section-header">
          <div>
            <p class="dv-eyebrow">Співпраця</p>
            <h2 class="dv-section-header__title">Партнери громади</h2>
          </div>
        </header>
        <div class="dv-logo-wall">
          <a
            v-for="partner in page.partners"
            :key="partner.id"
            class="dv-logo-wall__item"
            :href="partner.url"
            target="_blank"
            rel="noopener noreferrer"
            :aria-label="`${partner.label} (відкриється в новій вкладці)`"
          >
            <span
              v-if="partnerFallbacks.has(partner.id)"
              class="dv-logo-wall__fallback"
            >
              {{ partner.label }}
            </span>
            <img
              v-else
              :src="partner.logo.imageUrl"
              :alt="partner.label"
              loading="lazy"
              @error="markPartnerLogoFailed(partner.id)"
            />
          </a>
        </div>
      </div>
    </section>

    <section
      v-if="page.usefulLinks.length"
      class="dv-band"
      :class="
        bandTone(
          bandsBeforeContributions +
            page.sections.length +
            (page.partners.length ? 1 : 0),
        )
      "
    >
      <div class="dv-band__inner">
        <header class="dv-section-header">
          <div>
            <p class="dv-eyebrow">Добірка</p>
            <h2 class="dv-section-header__title">Корисні посилання</h2>
          </div>
        </header>
        <div class="dv-link-grid">
          <a
            v-for="link in page.usefulLinks"
            :key="link.id"
            class="dv-link-grid__item"
            :href="link.url"
            target="_blank"
            rel="noopener noreferrer"
          >
            <strong>{{ link.title }}</strong>
            <span aria-hidden="true">
              <Icon name="lucide:arrow-up-right" />
            </span>
          </a>
        </div>
      </div>
    </section>
  </main>
</template>

<style scoped>
/*
 * The composed page paints itself white so that `.dv-band.is-sunken` has
 * something to contrast against. Against the default grey canvas the two
 * tones are identical and the alternating rhythm disappears.
 */
.landing-page {
  color: var(--dv-text);
  background: var(--dv-surface);
}

/* Community head: a contact affordance, sized like a card not a hero panel. */
.landing-head {
  flex: 0 1 22rem;
}

.landing-head img {
  width: 48px;
  height: 56px;
  flex: 0 0 auto;
  object-fit: cover;
  border-radius: var(--dv-radius-sm);
}

.landing-head span {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.landing-head small {
  font-size: var(--dv-text-2xs);
  opacity: 0.8;
}

.landing-head strong {
  font-size: var(--dv-text-sm);
}

.landing-head b {
  display: grid;
  flex: 0 0 1.25rem;
  place-items: center;
  margin-left: auto;
  font-size: var(--dv-text-md);
}

/* Off-cover variant: the same object on a light surface. */
.landing-head--plain {
  display: flex;
  gap: var(--dv-space-3);
  align-items: center;
  padding: var(--dv-space-3);
  color: var(--dv-text);
  background: var(--dv-surface);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: var(--dv-radius-md);
  text-decoration: none;
}

.landing-head--plain:hover {
  color: var(--dv-text);
  background: var(--dv-surface-sunken);
}

.landing-head--plain small {
  color: var(--dv-text-muted);
  opacity: 1;
}

.landing-head--plain b {
  color: var(--dv-accent);
}

.landing-identity-band {
  display: flex;
  gap: var(--dv-space-6) var(--dv-space-8);
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
}

.landing-identity-band__identity .dv-hero__title {
  color: var(--dv-text-strong);
  text-shadow: none;
}

.landing-informers {
  display: grid;
  gap: var(--dv-space-4);
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr));
}

.landing-informers.is-small .dv-metric {
  padding: var(--dv-space-3);
}

.landing-informers.is-small .dv-metric__value {
  font-size: var(--dv-text-xl);
}

.landing-informers.is-large .dv-metric__value {
  font-size: var(--dv-text-3xl);
}

/* Editors may drop the card surface; the accent rule alone still groups the
   figures, so the toggle stays meaningful without harming legibility. */
.landing-informers.is-plain .dv-metric {
  padding-inline: var(--dv-space-4) 0;
  background: transparent;
  border-block: 0;
  border-inline-end: 0;
  border-radius: 0;
  box-shadow: none;
}

.landing-video {
  width: 100%;
  aspect-ratio: 16 / 9;
  border: 0;
  border-radius: var(--dv-radius-md);
}

.landing-welcome {
  max-width: 56rem;
  margin-top: var(--dv-space-3);
  color: var(--dv-text);
  font-size: var(--dv-text-2xl);
  font-weight: var(--dv-weight-medium);
  line-height: var(--dv-leading-snug);
  white-space: pre-line;
}
</style>
