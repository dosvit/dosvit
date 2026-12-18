import type { JobVacancyCard as JobVacancyCardModel } from '@dosvit/contracts/jobs'
import { describe, expect, it } from 'vitest'
import { createSSRApp, defineComponent, h } from 'vue'
import { renderToString } from 'vue/server-renderer'

import JobStatusBadge from '../../runtime/app/components/JobStatusBadge.vue'
import JobVacancyCard from '../../runtime/app/components/JobVacancyCard.vue'

const vacancy = {
  id: '8f000000-0000-4000-8000-000000000001',
  legacyId: 'legacy-vacancy-cuid',
  title: 'Головний спеціаліст із цифрових послуг',
  state: 'published',
  category: {
    id: '8f000000-0000-4000-8000-000000000002',
    name: 'Цифровий розвиток',
    color: '#d9232e',
    isActive: true,
    revision: 0,
    createdAt: '2026-07-01T09:00:00.000Z',
    updatedAt: '2026-07-01T09:00:00.000Z',
  },
  owner: {
    kind: 'community-structure-unit',
    unit: {
      id: '8f000000-0000-4000-8000-000000000003',
      slug: 'digital-office',
      kind: 'department',
      label: 'Відділ цифрового розвитку',
      position: null,
    },
    publicPath: '/cc-structure/unit/digital-office',
  },
  territorialUnit: {
    id: '8f000000-0000-4000-8000-000000000004',
    label: 'Сонячне',
  },
  employmentType: 'full-time',
  salaryAmount: '25000',
  applicationsCloseAt: '2026-08-15T20:59:59.000Z',
  acceptingApplications: true,
  publicPath: '/jobs/show/8f000000-0000-4000-8000-000000000001',
  createdAt: '2026-07-01T09:00:00.000Z',
  updatedAt: '2026-07-01T09:00:00.000Z',
} satisfies JobVacancyCardModel

const NuxtLink = defineComponent({
  props: { to: { type: String, required: true } },
  setup(props, { slots }) {
    return () => h('a', { href: props.to }, slots.default?.())
  },
})

const Icon = defineComponent({
  props: { name: { type: String, required: true } },
  setup(props) {
    return () => h('span', { 'aria-hidden': 'true', 'data-icon': props.name })
  },
})

describe('Jobs presentation components', () => {
  it('renders a vacancy card with its canonical link and civic-service facts', async () => {
    const app = createSSRApp(JobVacancyCard, { vacancy })
    app.component('NuxtLink', NuxtLink)
    app.component('Icon', Icon)
    const html = await renderToString(app)

    expect(html).toContain(vacancy.title)
    expect(html).toContain(vacancy.publicPath)
    expect(html).toContain('Відділ цифрового розвитку')
    expect(html).toContain('Повна зайнятість')
    expect(html).toMatch(/25[^<]*000[^<]*грн/u)
    expect(html).toContain('Прийом заявок')
  })

  it('renders localized, state-addressable workflow badges', async () => {
    const html = await renderToString(
      createSSRApp(JobStatusBadge, {
        kind: 'application',
        value: 'participation',
      }),
    )

    expect(html).toContain('data-state="participation"')
    expect(html).toContain('Допущено до конкурсу')
  })
})
