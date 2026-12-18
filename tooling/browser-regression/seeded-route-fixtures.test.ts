import { describe, expect, it } from 'vitest'

import { createAppealsTestFixture } from '../../features/appeals/server/test-fixture'
import { createBroadcastsTestFixture } from '../../features/broadcasts/server/test-fixture'
import { createCalendarTestFixture } from '../../features/calendar/server/test-fixture'
import { createCommunityStructureTestFixture } from '../../features/community-structure/server/test-fixture'
import { createDocumentsTestFixture } from '../../features/documents/server/test-fixture'
import { createEconomicProfileTestFixture } from '../../features/economic-profile/server/test-fixture'
import { createEnterprisesRegistryTestFixture } from '../../features/enterprises-registry/server/test-fixture'
import { createGenderEqualityTestFixture } from '../../features/gender-equality/server/test-fixture'
import { createInvestmentProjectsTestFixture } from '../../features/invest-projects/server/test-fixture'
import { createJobsTestFixture } from '../../features/jobs/server/test-fixture'
import { createMunicipalityProfileTestFixture } from '../../features/municipality-profile/server/test-fixture'
import { createNewsTestFixture } from '../../features/news/server/test-fixture'
import { createPetitionsTestFixture } from '../../features/petitions/server/test-fixture'
import { createPublicDiscussionsTestFixture } from '../../features/public-discussions/server/test-fixture'
import { createServicesTestFixture } from '../../features/services/server/test-fixture'
import { createStaticPagesTestFixture } from '../../features/static-pages/server/test-fixture'
import { createSurveyTestFixture } from '../../features/survey/server/test-fixture'
import { testMunicipality } from '../../packages/database/src/test-municipality'
import { seededRouteIdentities } from './seeded-route-cases'

const requiredRecord = <Record>(
  records: readonly Record[],
  predicate: (record: Record) => boolean,
  description: string,
): Record => {
  const record = records.find(predicate)
  if (!record) {
    throw new Error(
      `The repeatable municipality fixture has no ${description}.`,
    )
  }
  return record
}

describe('seeded browser-route fixture contract', () => {
  it('derives every checked-in route identity from the repeatable seeder factories', () => {
    const municipality = testMunicipality
    const appeals = createAppealsTestFixture(
      municipality.id,
      municipality.name,
      municipality.seededAt,
    )
    const broadcasts = createBroadcastsTestFixture(
      municipality.id,
      municipality.name,
      municipality.seededAt,
    )
    const calendar = createCalendarTestFixture(
      municipality.id,
      municipality.name,
      {
        id: municipality.territorialUnit.id,
        label: municipality.territorialUnit.name,
      },
      municipality.seededAt,
    )
    const communityStructure = createCommunityStructureTestFixture(
      municipality.id,
      municipality.name,
      municipality.seededAt,
    )
    const documents = createDocumentsTestFixture(
      municipality.id,
      municipality.name,
      municipality.seededAt,
    )
    const economicProfile = createEconomicProfileTestFixture(
      municipality.id,
      municipality.name,
      {
        id: municipality.territorialUnit.id,
        name: municipality.territorialUnit.name,
      },
      municipality.seededAt,
    )
    const enterprisesRegistry = createEnterprisesRegistryTestFixture(
      municipality.id,
      municipality.name,
      municipality.seededAt,
    )
    const genderEquality = createGenderEqualityTestFixture(
      municipality.id,
      municipality.name,
      municipality.seededAt,
    )
    const investmentProjects = createInvestmentProjectsTestFixture(
      municipality.id,
      municipality.name,
      municipality.seededAt,
    )
    const jobs = createJobsTestFixture(
      municipality.id,
      municipality.name,
      {
        id: municipality.territorialUnit.id,
        label: municipality.territorialUnit.name,
      },
      municipality.seededAt,
    )
    const municipalityProfile = createMunicipalityProfileTestFixture(
      municipality.id,
      municipality.name,
      municipality.shortName,
      municipality.seededAt,
    )
    const news = createNewsTestFixture(
      municipality.id,
      municipality.name,
      municipality.seededAt,
    )
    const petitions = createPetitionsTestFixture(municipality.id)
    const publicDiscussions = createPublicDiscussionsTestFixture(
      municipality.id,
      municipality.name,
      municipality.seededAt,
    )
    const services = createServicesTestFixture(
      municipality.id,
      municipality.name,
      municipality.seededAt,
    )
    const staticPages = createStaticPagesTestFixture(
      municipality.id,
      municipality.name,
      municipality.seededAt,
    )
    const survey = createSurveyTestFixture(
      municipality.id,
      municipality.name,
      municipality.seededAt,
    )

    const publishedBroadcast = requiredRecord(
      broadcasts.videos,
      (video) => video.state === 'published' && video.kind === 'board_meeting',
      'published board-meeting broadcast',
    )
    const publishedCalendarEvent = requiredRecord(
      calendar.events ?? [],
      (event) => event.state === 'published',
      'published calendar event',
    )
    const activeCommunityUnit = requiredRecord(
      communityStructure.units,
      (unit) => unit.status === 'active',
      'active community-structure unit',
    )
    const publishedDocument = requiredRecord(
      documents.documents,
      (document) => document.state === 'published',
      'published document',
    )
    const publishedArchive = requiredRecord(
      documents.archives,
      (archive) => archive.state === 'published',
      'published document archive',
    )
    const visibleEconomicSection = requiredRecord(
      economicProfile.sections,
      (section) => section.isVisible,
      'visible Economic Profile section',
    )
    const activeEnterprise = requiredRecord(
      enterprisesRegistry.enterprises,
      (enterprise) => enterprise.status === 'active',
      'active enterprise',
    )
    const publishedInvestmentProject = requiredRecord(
      investmentProjects.projects ?? [],
      (project) => project.lifecycle === 'published',
      'published investment project',
    )
    const publishedNewsArticle = requiredRecord(
      news.articles,
      (article) => article.state === 'published',
      'published news article',
    )
    const publishedServiceSection = requiredRecord(
      services.sections,
      (section) => section.state === 'published',
      'published service section',
    )
    const publishedInternalService = requiredRecord(
      services.items,
      (service) =>
        service.state === 'published' &&
        service.kind === 'internal' &&
        service.slug !== null,
      'published internal service',
    )
    const publishedStaticPage = requiredRecord(
      staticPages.pages,
      (page) => page.state === 'published' && page.group?.isActive === true,
      'published static page in an active group',
    )
    const activeStaticPageGroup = requiredRecord(
      staticPages.groups,
      (group) => group.isActive,
      'active static-page group',
    )
    const municipalityFeedback = requiredRecord(
      municipalityProfile.feedback,
      () => true,
      'municipality feedback record',
    )
    const publishedInternalServiceSlug = publishedInternalService.slug
    if (!publishedInternalServiceSlug) {
      throw new Error(
        'The repeatable municipality fixture internal service has no public slug.',
      )
    }

    expect({
      activeSurveyId: survey.ids.activeSurvey,
      answeredPetitionId: petitions.ids.answeredPetition,
      appealId: appeals.ids.publicAppeal,
      broadcastId: publishedBroadcast.id,
      calendarEventId: publishedCalendarEvent.id,
      calendarEventSlug: publishedCalendarEvent.slug,
      collectingPetitionId: petitions.ids.collectingPetition,
      communityUnitId: activeCommunityUnit.id,
      communityUnitSlug: activeCommunityUnit.slug,
      discussionActId: publicDiscussions.ids.primaryAct,
      discussionConsultationId: publicDiscussions.ids.upcomingConsultation,
      documentArchiveSlug: publishedArchive.slug,
      documentId: publishedDocument.id,
      economicSection: visibleEconomicSection.key,
      enterpriseId: activeEnterprise.id,
      enterpriseSlug: activeEnterprise.slug,
      finishedSurveyId: survey.ids.finishedSurvey,
      investmentProjectId: publishedInvestmentProject.id,
      investmentProjectSlug: publishedInvestmentProject.slug,
      jobApplicationId: jobs.ids.textApplication,
      jobVacancyId: jobs.ids.openVacancy,
      municipalityFeedbackId: municipalityFeedback.id,
      newsArticleId: publishedNewsArticle.id,
      newsArticleSlug: publishedNewsArticle.slug,
      serviceDetailSectionSlug: publishedInternalService.section.slug,
      serviceId: publishedInternalService.id,
      serviceSectionId: publishedServiceSection.id,
      serviceSectionSlug: publishedServiceSection.slug,
      serviceSlug: publishedInternalServiceSlug,
      staticGroupSlug: activeStaticPageGroup.slug,
      staticPageId: publishedStaticPage.id,
      staticPageSlug: publishedStaticPage.slug,
    }).toEqual(seededRouteIdentities)

    expect(genderEquality.sections).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          key: 'what-is-gender-equality',
          isPublished: true,
        }),
        expect.objectContaining({ key: 'videos', isPublished: true }),
      ]),
    )
  })
})
