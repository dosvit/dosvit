import type {
  LandingAdminAppearance,
  LandingAdminGalleryItem,
  LandingAdminInformer,
  LandingAdminPartner,
  LandingAdminSection,
  LandingAdminShortcut,
  LandingAdminUsefulLink,
  LandingAppearanceWrite,
  LandingGalleryItem,
  LandingGalleryItemWrite,
  LandingImage,
  LandingInformer,
  LandingInformerCreate,
  LandingInformerUpdate,
  LandingPartner,
  LandingPartnerCreate,
  LandingPartnerUpdate,
  LandingSection,
  LandingShortcut,
  LandingUsefulLink,
  LandingUsefulLinkCreate,
  LandingUsefulLinkUpdate,
} from '@dosvit/contracts/landing'

import { landingContributionByKey } from '../contributions'
import {
  createLandingAuditEvent,
  type InMemoryLandingRepository,
  type LandingAppearanceSeed,
  type LandingAuditEvent,
  type LandingAuditWriter,
  type LandingGalleryItemSeed,
  type LandingMutation,
  type LandingPartnerSeed,
  type LandingRepositorySeed,
} from './repository'

const ordered = <
  Value extends { readonly id: string; readonly sortOrder: number },
>(
  values: Iterable<Value>,
): Value[] =>
  [...values].sort(
    (left, right) =>
      left.sortOrder - right.sortOrder || left.id.localeCompare(right.id),
  )

const hasExactOrder = <Value>(
  values: ReadonlyMap<string, Value>,
  orderedIds: readonly string[],
): boolean =>
  orderedIds.length === values.size &&
  new Set(orderedIds).size === orderedIds.length &&
  orderedIds.every((id) => values.has(id))

const publicGalleryItem = ({
  createdAt: _createdAt,
  updatedAt: _updatedAt,
  ...item
}: LandingAdminGalleryItem): LandingGalleryItem => item

const publicInformer = ({
  createdAt: _createdAt,
  updatedAt: _updatedAt,
  ...informer
}: LandingAdminInformer): LandingInformer => informer

const publicShortcut = ({
  createdAt: _createdAt,
  updatedAt: _updatedAt,
  ...shortcut
}: LandingAdminShortcut): LandingShortcut => shortcut

const publicSection = ({
  createdAt: _createdAt,
  updatedAt: _updatedAt,
  ...section
}: LandingAdminSection): LandingSection => section

const publicPartner = ({
  isActive: _isActive,
  createdAt: _createdAt,
  updatedAt: _updatedAt,
  ...partner
}: LandingAdminPartner): LandingPartner => partner

const publicUsefulLink = ({
  isActive: _isActive,
  createdAt: _createdAt,
  updatedAt: _updatedAt,
  ...link
}: LandingAdminUsefulLink): LandingUsefulLink => link

/**
 * Transaction-like Landing state used by router and fixture tests. Audit is
 * appended before a proposed state swap, so audit failure leaves state intact.
 */
export const createInMemoryLandingRepository = (
  seed: LandingRepositorySeed,
  appendAuditEvent?: LandingAuditWriter['append'],
  generateId: () => string = () => crypto.randomUUID(),
): InMemoryLandingRepository => {
  let appearance: LandingAppearanceSeed = structuredClone(seed.appearance)
  let gallery = seed.gallery.map((item) => ({ ...item }))
  const informers = new Map(
    seed.informers.map((item) => [item.id, { ...item }] as const),
  )
  let shortcuts = new Map(
    seed.shortcuts.map((item) => [item.id, { ...item }] as const),
  )
  let sections = new Map(
    seed.sections.map((item) => [item.id, { ...item }] as const),
  )
  const partners = new Map(
    seed.partners.map((item) => [item.id, { ...item }] as const),
  )
  const usefulLinks = new Map(
    seed.usefulLinks.map((item) => [item.id, { ...item }] as const),
  )
  const storedObjects = new Map(
    seed.storedObjects.map((object) => [object.id, { ...object }] as const),
  )
  const allocatedIds = new Set([
    ...gallery.map((item) => item.id),
    ...informers.keys(),
    ...shortcuts.keys(),
    ...sections.keys(),
    ...partners.keys(),
    ...usefulLinks.keys(),
  ])
  const auditEvents: LandingAuditEvent[] = []

  const recordAudit = async (event: LandingAuditEvent): Promise<void> => {
    await appendAuditEvent?.(event)
    auditEvents.push(structuredClone(event))
  }

  const readyImage = (objectId: string | null): LandingImage | null => {
    if (!objectId) {
      return null
    }
    const object = storedObjects.get(objectId)
    if (
      !object ||
      object.municipalityId !== seed.municipalityId ||
      object.ownerFeature !== 'landing' ||
      object.state !== 'ready'
    ) {
      return null
    }
    return {
      id: object.id,
      originalName: object.originalName,
      mediaType: object.mediaType,
      sizeBytes: object.sizeBytes,
      imageUrl: object.imageUrl,
    }
  }

  const requireReadyImage = (objectId: string): LandingImage => {
    const image = readyImage(objectId)
    if (!image) {
      throw new Error(
        `Landing fixture references unavailable object ${objectId}`,
      )
    }
    return image
  }

  const projectAppearance = (): LandingAdminAppearance => ({
    emblemSize: appearance.emblemSize,
    titleSize: appearance.titleSize,
    emblemAlignment: appearance.emblemAlignment,
    identitySurface: appearance.identitySurface,
    informersSurface: appearance.informersSurface,
    coverMode: appearance.coverMode,
    cover: readyImage(appearance.coverObjectId),
    showCommunityHead: appearance.showCommunityHead,
    informerSize: appearance.informerSize,
    informerCardsHaveBackground: appearance.informerCardsHaveBackground,
    welcomeEnabled: appearance.welcomeEnabled,
    welcomeText: appearance.welcomeText,
    shortcutCorner: appearance.shortcutCorner,
    shortcutShape: appearance.shortcutShape,
    shortcutSize: appearance.shortcutSize,
    youtubeVideoId: appearance.youtubeVideoId,
    createdAt: appearance.createdAt,
    updatedAt: appearance.updatedAt,
  })

  const projectGallery = (): LandingAdminGalleryItem[] =>
    [...gallery]
      .sort(
        (left, right) =>
          left.sortOrder - right.sortOrder || left.id.localeCompare(right.id),
      )
      .map((item) => ({
        id: item.id,
        object: requireReadyImage(item.objectId),
        altText: item.altText,
        sortOrder: item.sortOrder,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
      }))

  const projectPartner = (
    partner: LandingPartnerSeed,
  ): LandingAdminPartner => ({
    id: partner.id,
    logo: requireReadyImage(partner.logoObjectId),
    label: partner.label,
    url: partner.url,
    isActive: partner.isActive,
    sortOrder: partner.sortOrder,
    createdAt: partner.createdAt,
    updatedAt: partner.updatedAt,
  })

  const orderedPartners = (): LandingAdminPartner[] =>
    ordered(partners.values()).map(projectPartner)

  const orderedUsefulLinks = (): LandingAdminUsefulLink[] =>
    ordered(usefulLinks.values()).map((link) => ({ ...link }))

  const nextId = (): string => {
    const id = generateId()
    if (allocatedIds.has(id)) {
      throw new Error(`Generated duplicate Landing identifier ${id}`)
    }
    allocatedIds.add(id)
    return id
  }

  const removeAndCompact = <
    Value extends {
      readonly id: string
      readonly sortOrder: number
      readonly updatedAt: string
    },
  >(
    values: Map<string, Value>,
    id: string,
    occurredAt: Date,
  ): void => {
    values.delete(id)
    const timestamp = occurredAt.toISOString()
    for (const [index, value] of ordered(values.values()).entries()) {
      values.set(value.id, {
        ...value,
        sortOrder: index,
        updatedAt: timestamp,
      })
    }
  }

  return {
    async getPage(enabledFeatureKeys) {
      const enabled = new Set(enabledFeatureKeys)
      const editorAppearance = projectAppearance()
      const {
        createdAt: _createdAt,
        updatedAt: _updatedAt,
        ...publicAppearance
      } = editorAppearance
      const visibleInformers = ordered(informers.values())
      const publicInformers =
        visibleInformers.length >= 2 && visibleInformers.length <= 6
          ? visibleInformers.map(publicInformer)
          : []
      const visibleShortcuts = ordered(shortcuts.values()).filter((shortcut) =>
        enabled.has(shortcut.featureKey),
      )
      const publicShortcuts =
        visibleShortcuts.length >= 3 && visibleShortcuts.length <= 12
          ? visibleShortcuts.map(publicShortcut)
          : []
      const publicSections = ordered(sections.values())
        .filter((section) => {
          const definition = landingContributionByKey.get(
            section.contributionKey,
          )
          return definition ? enabled.has(definition.featureKey) : false
        })
        .map(publicSection)

      return {
        appearance: publicAppearance,
        gallery: projectGallery().map(publicGalleryItem),
        informers: publicInformers,
        shortcuts: publicShortcuts,
        sections: publicSections,
        partners: orderedPartners()
          .filter((partner) => partner.isActive)
          .map(publicPartner),
        usefulLinks: orderedUsefulLinks()
          .filter((link) => link.isActive)
          .map(publicUsefulLink),
      }
    },

    async getEditor() {
      return {
        appearance: projectAppearance(),
        gallery: projectGallery(),
        informers: ordered(informers.values()).map((item) => ({ ...item })),
        shortcuts: ordered(shortcuts.values()).map((item) => ({ ...item })),
        sections: ordered(sections.values()).map((item) => ({ ...item })),
        partners: orderedPartners(),
        usefulLinks: orderedUsefulLinks(),
      }
    },

    async updateAppearance(input: LandingAppearanceWrite, mutation) {
      if (input.coverObjectId && !readyImage(input.coverObjectId)) {
        return { kind: 'object-not-ready' }
      }
      const previous = appearance
      const updated: LandingAppearanceSeed = {
        ...input,
        createdAt: previous.createdAt,
        updatedAt: mutation.occurredAt.toISOString(),
      }
      await recordAudit(
        createLandingAuditEvent(
          'landing.appearance.updated',
          { type: 'appearance', id: 'singleton' },
          {
            previousCoverObjectId: previous.coverObjectId,
            coverObjectId: updated.coverObjectId,
            previousCoverMode: previous.coverMode,
            coverMode: updated.coverMode,
            previousWelcomeEnabled: previous.welcomeEnabled,
            welcomeEnabled: updated.welcomeEnabled,
          },
          mutation,
        ),
      )
      appearance = updated
      return { kind: 'saved', value: projectAppearance() }
    },

    async replaceGallery(items: readonly LandingGalleryItemWrite[], mutation) {
      if (items.some((item) => !readyImage(item.objectId))) {
        return { kind: 'object-not-ready' }
      }
      const previousById = new Map(gallery.map((item) => [item.id, item]))
      const timestamp = mutation.occurredAt.toISOString()
      const replacement: LandingGalleryItemSeed[] = items.map(
        (item, sortOrder) => ({
          id: item.id,
          objectId: item.objectId,
          altText: item.altText,
          sortOrder,
          createdAt: previousById.get(item.id)?.createdAt ?? timestamp,
          updatedAt: timestamp,
        }),
      )
      await recordAudit(
        createLandingAuditEvent(
          'landing.gallery.replaced',
          { type: 'gallery', id: 'gallery' },
          {
            previousIds: gallery.map((item) => item.id),
            ids: replacement.map((item) => item.id),
            objectIds: replacement.map((item) => item.objectId),
          },
          mutation,
        ),
      )
      gallery = replacement
      return { kind: 'saved', value: projectGallery() }
    },

    async createInformer(input: LandingInformerCreate, mutation) {
      if (informers.size >= 6) {
        return { kind: 'limit-reached' }
      }
      const timestamp = mutation.occurredAt.toISOString()
      const informer: LandingAdminInformer = {
        id: nextId(),
        ...input,
        sortOrder: informers.size,
        createdAt: timestamp,
        updatedAt: timestamp,
      }
      await recordAudit(
        createLandingAuditEvent(
          'landing.informer.created',
          { type: 'informer', id: informer.id },
          { sortOrder: informer.sortOrder },
          mutation,
        ),
      )
      informers.set(informer.id, informer)
      return { kind: 'saved', value: { ...informer } }
    },

    async updateInformer(input: LandingInformerUpdate, mutation) {
      const current = informers.get(input.id)
      if (!current) {
        return { kind: 'not-found' }
      }
      const updated: LandingAdminInformer = {
        ...current,
        value: input.value,
        title: input.title,
        description: input.description,
        updatedAt: mutation.occurredAt.toISOString(),
      }
      await recordAudit(
        createLandingAuditEvent(
          'landing.informer.updated',
          { type: 'informer', id: current.id },
          { sortOrder: current.sortOrder },
          mutation,
        ),
      )
      informers.set(current.id, updated)
      return { kind: 'saved', value: { ...updated } }
    },

    async removeInformer(id: string, mutation: LandingMutation) {
      const current = informers.get(id)
      if (!current) {
        return { kind: 'not-found' }
      }
      await recordAudit(
        createLandingAuditEvent(
          'landing.informer.removed',
          { type: 'informer', id },
          { removedSortOrder: current.sortOrder },
          mutation,
        ),
      )
      removeAndCompact(informers, id, mutation.occurredAt)
      return { kind: 'removed', id }
    },

    async reorderInformers(orderedIds, mutation) {
      if (!hasExactOrder(informers, orderedIds)) {
        return { kind: 'incomplete-order' }
      }
      const timestamp = mutation.occurredAt.toISOString()
      const replacement = new Map(
        orderedIds.map((id, sortOrder) => {
          const informer = informers.get(id)
          if (!informer) {
            throw new Error(`Validated Landing informer ${id} disappeared`)
          }
          return [id, { ...informer, sortOrder, updatedAt: timestamp }] as const
        }),
      )
      await recordAudit(
        createLandingAuditEvent(
          'landing.informers.reordered',
          { type: 'informer', id: 'all' },
          {
            previousIds: ordered(informers.values()).map((item) => item.id),
            ids: orderedIds,
          },
          mutation,
        ),
      )
      informers.clear()
      for (const [id, informer] of replacement) {
        informers.set(id, informer)
      }
      return {
        kind: 'saved',
        value: ordered(informers.values()).map((item) => ({ ...item })),
      }
    },

    async replaceShortcuts(featureKeys, mutation) {
      if (featureKeys.length > 12) {
        return { kind: 'limit-reached' }
      }
      const currentByFeature = new Map(
        [...shortcuts.values()].map((item) => [item.featureKey, item]),
      )
      const timestamp = mutation.occurredAt.toISOString()
      const replacement = new Map(
        featureKeys.map((featureKey, sortOrder) => {
          const current = currentByFeature.get(featureKey)
          const shortcut: LandingAdminShortcut = {
            id: current?.id ?? nextId(),
            featureKey,
            sortOrder,
            createdAt: current?.createdAt ?? timestamp,
            updatedAt: timestamp,
          }
          return [shortcut.id, shortcut] as const
        }),
      )
      await recordAudit(
        createLandingAuditEvent(
          'landing.shortcuts.replaced',
          { type: 'shortcuts', id: 'all' },
          {
            previousKeys: ordered(shortcuts.values()).map(
              (item) => item.featureKey,
            ),
            keys: featureKeys,
          },
          mutation,
        ),
      )
      shortcuts = replacement
      return {
        kind: 'saved',
        value: ordered(shortcuts.values()).map((item) => ({ ...item })),
      }
    },

    async replaceSections(contributionKeys, mutation) {
      const currentByKey = new Map(
        [...sections.values()].map((item) => [item.contributionKey, item]),
      )
      const timestamp = mutation.occurredAt.toISOString()
      const replacement = new Map(
        contributionKeys.map((contributionKey, sortOrder) => {
          const current = currentByKey.get(contributionKey)
          const section: LandingAdminSection = {
            id: current?.id ?? nextId(),
            contributionKey,
            sortOrder,
            createdAt: current?.createdAt ?? timestamp,
            updatedAt: timestamp,
          }
          return [section.id, section] as const
        }),
      )
      await recordAudit(
        createLandingAuditEvent(
          'landing.sections.replaced',
          { type: 'sections', id: 'all' },
          {
            previousKeys: ordered(sections.values()).map(
              (item) => item.contributionKey,
            ),
            keys: contributionKeys,
          },
          mutation,
        ),
      )
      sections = replacement
      return {
        kind: 'saved',
        value: ordered(sections.values()).map((item) => ({ ...item })),
      }
    },

    async createPartner(input: LandingPartnerCreate, mutation) {
      if (!readyImage(input.logoObjectId)) {
        return { kind: 'object-not-ready' }
      }
      const timestamp = mutation.occurredAt.toISOString()
      const partner: LandingPartnerSeed = {
        id: nextId(),
        ...input,
        sortOrder: partners.size,
        createdAt: timestamp,
        updatedAt: timestamp,
      }
      await recordAudit(
        createLandingAuditEvent(
          'landing.partner.created',
          { type: 'partner', id: partner.id },
          {
            logoObjectId: partner.logoObjectId,
            isActive: partner.isActive,
            sortOrder: partner.sortOrder,
          },
          mutation,
        ),
      )
      partners.set(partner.id, partner)
      return { kind: 'saved', value: projectPartner(partner) }
    },

    async updatePartner(input: LandingPartnerUpdate, mutation) {
      const current = partners.get(input.id)
      if (!current) {
        return { kind: 'not-found' }
      }
      if (!readyImage(input.logoObjectId)) {
        return { kind: 'object-not-ready' }
      }
      const updated: LandingPartnerSeed = {
        ...current,
        logoObjectId: input.logoObjectId,
        label: input.label,
        url: input.url,
        updatedAt: mutation.occurredAt.toISOString(),
      }
      await recordAudit(
        createLandingAuditEvent(
          'landing.partner.updated',
          { type: 'partner', id: current.id },
          {
            previousLogoObjectId: current.logoObjectId,
            logoObjectId: updated.logoObjectId,
            isActive: updated.isActive,
          },
          mutation,
        ),
      )
      partners.set(current.id, updated)
      return { kind: 'saved', value: projectPartner(updated) }
    },

    async setPartnerActive(id, isActive, mutation) {
      const current = partners.get(id)
      if (!current) {
        return { kind: 'not-found' }
      }
      const updated: LandingPartnerSeed = {
        ...current,
        isActive,
        updatedAt: mutation.occurredAt.toISOString(),
      }
      await recordAudit(
        createLandingAuditEvent(
          'landing.partner.activation-changed',
          { type: 'partner', id },
          {
            previousIsActive: current.isActive,
            isActive,
          },
          mutation,
        ),
      )
      partners.set(id, updated)
      return { kind: 'saved', value: projectPartner(updated) }
    },

    async removePartner(id, mutation) {
      const current = partners.get(id)
      if (!current) {
        return { kind: 'not-found' }
      }
      await recordAudit(
        createLandingAuditEvent(
          'landing.partner.removed',
          { type: 'partner', id },
          {
            removedLogoObjectId: current.logoObjectId,
            removedIsActive: current.isActive,
          },
          mutation,
        ),
      )
      removeAndCompact(partners, id, mutation.occurredAt)
      return { kind: 'removed', id }
    },

    async reorderPartners(orderedIds, mutation) {
      if (!hasExactOrder(partners, orderedIds)) {
        return { kind: 'incomplete-order' }
      }
      const timestamp = mutation.occurredAt.toISOString()
      const replacement = orderedIds.map((id, sortOrder) => {
        const partner = partners.get(id)
        if (!partner) {
          throw new Error(`Validated Landing partner ${id} disappeared`)
        }
        return { ...partner, sortOrder, updatedAt: timestamp }
      })
      await recordAudit(
        createLandingAuditEvent(
          'landing.partners.reordered',
          { type: 'partner', id: 'all' },
          {
            previousIds: ordered(partners.values()).map((item) => item.id),
            ids: orderedIds,
          },
          mutation,
        ),
      )
      partners.clear()
      for (const partner of replacement) {
        partners.set(partner.id, partner)
      }
      return { kind: 'saved', value: orderedPartners() }
    },

    async createUsefulLink(input: LandingUsefulLinkCreate, mutation) {
      const timestamp = mutation.occurredAt.toISOString()
      const link: LandingAdminUsefulLink = {
        id: nextId(),
        ...input,
        sortOrder: usefulLinks.size,
        createdAt: timestamp,
        updatedAt: timestamp,
      }
      await recordAudit(
        createLandingAuditEvent(
          'landing.useful-link.created',
          { type: 'useful-link', id: link.id },
          { isActive: link.isActive, sortOrder: link.sortOrder },
          mutation,
        ),
      )
      usefulLinks.set(link.id, link)
      return { kind: 'saved', value: { ...link } }
    },

    async updateUsefulLink(input: LandingUsefulLinkUpdate, mutation) {
      const current = usefulLinks.get(input.id)
      if (!current) {
        return { kind: 'not-found' }
      }
      const updated: LandingAdminUsefulLink = {
        ...current,
        title: input.title,
        url: input.url,
        updatedAt: mutation.occurredAt.toISOString(),
      }
      await recordAudit(
        createLandingAuditEvent(
          'landing.useful-link.updated',
          { type: 'useful-link', id: current.id },
          { isActive: current.isActive, sortOrder: current.sortOrder },
          mutation,
        ),
      )
      usefulLinks.set(current.id, updated)
      return { kind: 'saved', value: { ...updated } }
    },

    async setUsefulLinkActive(id, isActive, mutation) {
      const current = usefulLinks.get(id)
      if (!current) {
        return { kind: 'not-found' }
      }
      const updated: LandingAdminUsefulLink = {
        ...current,
        isActive,
        updatedAt: mutation.occurredAt.toISOString(),
      }
      await recordAudit(
        createLandingAuditEvent(
          'landing.useful-link.activation-changed',
          { type: 'useful-link', id },
          {
            previousIsActive: current.isActive,
            isActive,
          },
          mutation,
        ),
      )
      usefulLinks.set(id, updated)
      return { kind: 'saved', value: { ...updated } }
    },

    async removeUsefulLink(id, mutation) {
      const current = usefulLinks.get(id)
      if (!current) {
        return { kind: 'not-found' }
      }
      await recordAudit(
        createLandingAuditEvent(
          'landing.useful-link.removed',
          { type: 'useful-link', id },
          {
            removedIsActive: current.isActive,
            removedSortOrder: current.sortOrder,
          },
          mutation,
        ),
      )
      removeAndCompact(usefulLinks, id, mutation.occurredAt)
      return { kind: 'removed', id }
    },

    async reorderUsefulLinks(orderedIds, mutation) {
      if (!hasExactOrder(usefulLinks, orderedIds)) {
        return { kind: 'incomplete-order' }
      }
      const timestamp = mutation.occurredAt.toISOString()
      const replacement = orderedIds.map((id, sortOrder) => {
        const link = usefulLinks.get(id)
        if (!link) {
          throw new Error(`Validated Landing useful link ${id} disappeared`)
        }
        return { ...link, sortOrder, updatedAt: timestamp }
      })
      await recordAudit(
        createLandingAuditEvent(
          'landing.useful-links.reordered',
          { type: 'useful-link', id: 'all' },
          {
            previousIds: ordered(usefulLinks.values()).map((item) => item.id),
            ids: orderedIds,
          },
          mutation,
        ),
      )
      usefulLinks.clear()
      for (const link of replacement) {
        usefulLinks.set(link.id, link)
      }
      return { kind: 'saved', value: orderedUsefulLinks() }
    },

    listAuditEvents() {
      return auditEvents.map((event) => structuredClone(event))
    },
  }
}
