import {
  type TiptapDocument,
  tiptapDocumentSchema,
} from '@dosvit/contracts/rich-text'
import type {
  CitizenServiceAdminDetail,
  CitizenServiceWrite,
  ServiceSectionAdminDetail,
  ServiceSectionWrite,
} from '@dosvit/contracts/services'
import { emptyServicesDocument } from '@dosvit/contracts/services'
import type { ComputedRef, Ref } from 'vue'
import { computed, ref } from 'vue'

type PersistedServicesRecord = {
  readonly id: string
}

type PersistedServicesFormIdentity = {
  readonly id: Ref<string | null>
  readonly isCreating: ComputedRef<boolean>
  readonly acceptRecord: (record: PersistedServicesRecord) => void
}

// Nuxt keeps the create-route component visible while the edit route resolves.
// Retain the newly persisted ID so actions in that transition window address the
// saved record instead of silently behaving like another create-route action.
export function usePersistedServicesFormIdentity(
  initialId: string | null,
): PersistedServicesFormIdentity {
  const id = ref(initialId)

  return {
    id,
    isCreating: computed(() => id.value === null),
    acceptRecord(record) {
      id.value = record.id
    },
  }
}

// Zod returns a plain deep copy even when Nuxt supplied a Vue proxy. Native
// structuredClone rejects those proxies on server-rendered edit routes.
const cloneServicesDocument = (document: TiptapDocument): TiptapDocument =>
  tiptapDocumentSchema.parse(document)

export function createEmptyServiceSection(): ServiceSectionWrite {
  return {
    slug: '',
    title: '',
    welcome: cloneServicesDocument(emptyServicesDocument),
    iconKey: 1,
    sortOrder: 0,
    parentId: null,
    responsible: null,
    newsTagId: null,
    documentTagId: null,
  }
}

export function serviceSectionDetailToWrite(
  section: ServiceSectionAdminDetail,
): ServiceSectionWrite {
  return {
    slug: section.slug,
    title: section.title,
    welcome: cloneServicesDocument(section.welcome),
    iconKey: section.iconKey,
    sortOrder: section.sortOrder,
    parentId: section.parentId,
    responsible: section.responsible ? { ...section.responsible } : null,
    newsTagId: section.newsTagId,
    documentTagId: section.documentTagId,
  }
}

export function createEmptyCitizenService(sectionId = ''): CitizenServiceWrite {
  return {
    kind: 'internal',
    sectionId,
    slug: '',
    externalUrl: null,
    title: '',
    sortOrder: 0,
    body: cloneServicesDocument(emptyServicesDocument),
    instructions: cloneServicesDocument(emptyServicesDocument),
    serviceTerm: null,
    refusal: cloneServicesDocument(emptyServicesDocument),
    resultText: null,
    mapUrl: null,
    onlineLinks: [],
    regulatoryLinks: [],
    rates: [],
    providerIds: [],
    relatedDocumentIds: [],
    rateRegulationDocumentIds: [],
    templates: [],
  }
}

export function citizenServiceDetailToWrite(
  item: CitizenServiceAdminDetail,
): CitizenServiceWrite {
  return {
    kind: item.kind,
    sectionId: item.section.id,
    slug: item.slug,
    externalUrl: item.externalUrl,
    title: item.title,
    sortOrder: item.sortOrder,
    body: cloneServicesDocument(item.body),
    instructions: cloneServicesDocument(item.instructions),
    serviceTerm: item.serviceTerm,
    refusal: cloneServicesDocument(item.refusal),
    resultText: item.resultText,
    mapUrl: item.mapUrl,
    onlineLinks: item.onlineLinks.map((link) => ({
      id: link.id,
      title: link.title,
      url: link.url,
      sortOrder: link.sortOrder,
    })),
    regulatoryLinks: item.regulatoryLinks.map((link) => ({
      id: link.id,
      title: link.title,
      url: link.url,
      sortOrder: link.sortOrder,
    })),
    rates: item.rates.map((rate) => ({
      id: rate.id,
      title: rate.title,
      unit: rate.unit,
      rateText: rate.rateText,
      note: rate.note,
      sortOrder: rate.sortOrder,
    })),
    providerIds: [...item.providerIds],
    relatedDocumentIds: [...item.relatedDocumentIds],
    rateRegulationDocumentIds: [...item.rateRegulationDocumentIds],
    templates: item.templates.map((template) => ({
      id: template.id,
      objectId: template.objectId,
      title: template.title,
      sortOrder: template.sortOrder,
    })),
  }
}

export function hasDormantInternalServiceContent(
  service: CitizenServiceWrite,
): boolean {
  const documents = [service.body, service.instructions, service.refusal]
  const hasRichText = documents.some(
    (document) =>
      document.content?.some(
        (node) =>
          node.type !== 'paragraph' ||
          (node.content !== undefined && node.content.length > 0),
      ) ?? false,
  )
  return (
    hasRichText ||
    (service.slug !== null && service.slug.trim().length > 0) ||
    service.serviceTerm !== null ||
    service.resultText !== null ||
    service.mapUrl !== null ||
    service.onlineLinks.length > 0 ||
    service.regulatoryLinks.length > 0 ||
    service.rates.length > 0 ||
    service.providerIds.length > 0 ||
    service.relatedDocumentIds.length > 0 ||
    service.rateRegulationDocumentIds.length > 0 ||
    service.templates.length > 0
  )
}
