import CalendarLandingLatest from '@dosvit/calendar/landing-component'
import DocumentsLandingLatest from '@dosvit/documents/landing-component'
import type { CompleteLandingContributionComponents } from '@dosvit/landing/runtime/surface'
import LinksLandingExternal from '@dosvit/links/landing-component'
import NewsLandingLatest from '@dosvit/news/landing-component'
import ServicesLandingCatalog from '@dosvit/services/landing-component'
import { markRaw } from 'vue'

import ParticipationBudgetLanding from '../components/landing/ParticipationBudgetLanding.vue'
import SurveyLandingLatest from '../components/landing/SurveyLandingLatest.vue'

/** Every persisted Landing contribution key must have a compiled host component. */
export const publicLandingContributionComponents = {
  'documents.latest-documents': markRaw(DocumentsLandingLatest),
  'news.latest-news': markRaw(NewsLandingLatest),
  'services.latest-services': markRaw(ServicesLandingCatalog),
  'calendar.latest-events': markRaw(CalendarLandingLatest),
  'links.external-links': markRaw(LinksLandingExternal),
  'survey.latest-surveys': markRaw(SurveyLandingLatest),
  'participation-budget.participation-budget': markRaw(
    ParticipationBudgetLanding,
  ),
} satisfies CompleteLandingContributionComponents
