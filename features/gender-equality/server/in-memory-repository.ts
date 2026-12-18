import {
  type GenderEqualityAdminSection,
  type GenderEqualitySettings,
  genderEqualitySectionKeys,
  genderEqualitySectionTitles,
} from '@dosvit/contracts/gender-equality'

import type {
  GenderEqualityAuditEvent,
  GenderEqualityAuditWriter,
  GenderEqualityMutation,
  GenderEqualityRepositorySeed,
  InMemoryGenderEqualityRepository,
  PreparedGenderEqualitySectionUpdate,
} from './repository'

const cloneSection = (
  section: GenderEqualityAdminSection,
): GenderEqualityAdminSection => ({
  ...section,
  body: structuredClone(section.body),
})

const cloneSettings = (
  settings: GenderEqualitySettings,
): GenderEqualitySettings => ({ ...settings })

const changedSectionFields = (
  current: GenderEqualityAdminSection,
  input: PreparedGenderEqualitySectionUpdate,
): readonly string[] => {
  const changed: string[] = []
  if (JSON.stringify(current.body) !== JSON.stringify(input.body)) {
    changed.push('body')
  }
  if (current.isPublished !== input.isPublished) {
    changed.push('isPublished')
  }
  return changed
}

const appendAudit = async (
  events: GenderEqualityAuditEvent[],
  writer: GenderEqualityAuditWriter | undefined,
  event: GenderEqualityAuditEvent,
): Promise<void> => {
  events.push(structuredClone(event))
  await writer?.append(event)
}

const auditActor = (mutation: GenderEqualityMutation) => ({
  kind: 'authenticated' as const,
  ...mutation.actor,
})

export const createInMemoryGenderEqualityRepository = (
  seed: GenderEqualityRepositorySeed,
  auditWriter?: GenderEqualityAuditWriter,
): InMemoryGenderEqualityRepository => {
  const sections = new Map(
    seed.sections.map((section) => [section.key, cloneSection(section)]),
  )
  let settings = cloneSettings(seed.settings)
  const newsTags = seed.newsTags.map((tag) => ({ ...tag }))
  const documentTags = seed.documentTags.map((tag) => ({ ...tag }))
  const relatedNews = seed.relatedNews.map((item) => ({ ...item }))
  const relatedDocuments = seed.relatedDocuments.map((item) => ({ ...item }))
  const auditEvents: GenderEqualityAuditEvent[] = []

  const orderedSections = (): GenderEqualityAdminSection[] =>
    genderEqualitySectionKeys.map((key) => {
      const section = sections.get(key)
      if (!section) {
        throw new Error(`Gender Equality section ${key} is missing.`)
      }
      return cloneSection(section)
    })

  return {
    async publicContent() {
      return {
        sections: orderedSections()
          .filter((section) => section.isPublished)
          .map(
            ({
              body: _body,
              isPublished: _published,
              revision: _revision,
              ...section
            }) => section,
          ),
        relatedNews:
          settings.newsTagId === null
            ? []
            : relatedNews.map((item) => ({ ...item })),
        relatedDocuments:
          settings.documentsTagId === null
            ? []
            : relatedDocuments.map((item) => ({ ...item })),
      }
    },

    async adminData() {
      return {
        sections: orderedSections(),
        settings: cloneSettings(settings),
        newsTags: newsTags.map((tag) => ({ ...tag })),
        documentTags: documentTags.map((tag) => ({ ...tag })),
      }
    },

    async updateSection(input, mutation) {
      const current = sections.get(input.key)
      if (!current) {
        return { kind: 'not-found' }
      }
      if (current.revision !== input.expectedRevision) {
        return { kind: 'revision-conflict' }
      }
      const next: GenderEqualityAdminSection = {
        key: input.key,
        title: genderEqualitySectionTitles[input.key],
        body: structuredClone(input.body),
        bodyHtml: input.bodyHtml,
        isPublished: input.isPublished,
        revision: current.revision + 1,
        updatedAt: mutation.occurredAt.toISOString(),
      }
      sections.set(input.key, next)
      await appendAudit(auditEvents, auditWriter, {
        actor: auditActor(mutation),
        requestId: mutation.requestId,
        featureKey: 'gender-equality',
        action: 'gender-equality.section.updated',
        target: { type: 'gender-equality-section', id: input.key },
        details: {
          previousRevision: current.revision,
          revision: next.revision,
          isPublished: next.isPublished,
          changedFields: changedSectionFields(current, input),
          newsTagId: null,
          documentsTagId: null,
        },
        occurredAt: mutation.occurredAt,
      })
      return { kind: 'updated', value: cloneSection(next) }
    },

    async updateSettings(input, mutation) {
      if (
        (input.newsTagId !== null &&
          !newsTags.some((tag) => tag.id === input.newsTagId)) ||
        (input.documentsTagId !== null &&
          !documentTags.some((tag) => tag.id === input.documentsTagId))
      ) {
        return { kind: 'reference-not-found' }
      }
      if (settings.revision !== input.expectedRevision) {
        return { kind: 'revision-conflict' }
      }
      const changedFields = [
        ...(settings.newsTagId === input.newsTagId ? [] : ['newsTagId']),
        ...(settings.documentsTagId === input.documentsTagId
          ? []
          : ['documentsTagId']),
      ]
      const previousRevision = settings.revision
      settings = {
        newsTagId: input.newsTagId,
        documentsTagId: input.documentsTagId,
        revision: previousRevision + 1,
        updatedAt: mutation.occurredAt.toISOString(),
      }
      await appendAudit(auditEvents, auditWriter, {
        actor: auditActor(mutation),
        requestId: mutation.requestId,
        featureKey: 'gender-equality',
        action: 'gender-equality.settings.updated',
        target: { type: 'gender-equality-settings', id: 'default' },
        details: {
          previousRevision,
          revision: settings.revision,
          isPublished: null,
          changedFields,
          newsTagId: settings.newsTagId,
          documentsTagId: settings.documentsTagId,
        },
        occurredAt: mutation.occurredAt,
      })
      return { kind: 'updated', value: cloneSettings(settings) }
    },

    listAuditEvents() {
      return auditEvents.map((event) => structuredClone(event))
    },
  }
}
