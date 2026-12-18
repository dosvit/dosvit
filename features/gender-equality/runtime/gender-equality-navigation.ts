import type {
  GenderEqualityPublicContent,
  GenderEqualitySectionKey,
} from '@dosvit/contracts/gender-equality'

export type GenderEqualityNavigationItem = {
  readonly key: string
  readonly label: string
  readonly path: string
  readonly children: readonly GenderEqualityNavigationItem[]
}

const root = '/gender-equality'
const labels = {
  general: 'Загальна інформація',
  passport: 'Гендерний паспорт громади',
  policy: 'Політика гендерної рівності громади',
  budgeting: 'Гендерно орієнтоване бюджетування',
  action: 'План дій із покращення стану гендерної рівності',
  audit: 'Гендерний аудит доступності',
  charter:
    'Європейська Хартія рівності жінок та чоловіків у житті місцевих громад',
  initiatives:
    'Підтримка владою ініціатив громадян та громадянок, спрямованих на досягнення гендерної рівності',
  news: 'Новини',
  resources: 'Корисні ресурси',
} as const

const leaf = (key: string, label: string, path: string) => ({
  key,
  label,
  path,
  children: [],
})

export const genderEqualityGeneralKeys = [
  'what-is-gender-equality',
  'ukrainian-legislation',
  'international-obligations',
] as const satisfies readonly GenderEqualitySectionKey[]

export const genderEqualityPolicyKeys = [
  'videos',
  'action-plan-to-improve-gender-equality',
  'gender-accessibility-audit',
  'european-charter-for-equality-between-women-and-men-in-the-life-of-local-communities',
  'government-support-for-citizens-initiatives-aimed-at-achieving-gender-equality',
] as const satisfies readonly GenderEqualitySectionKey[]

export const buildGenderEqualityNavigation = (
  content: GenderEqualityPublicContent,
): readonly GenderEqualityNavigationItem[] => {
  const sections = new Set(content.sections.map((section) => section.key))
  const navigation: GenderEqualityNavigationItem[] = []

  if (genderEqualityGeneralKeys.some((key) => sections.has(key))) {
    navigation.push(leaf('general', labels.general, `${root}/general`))
  }
  if (sections.has('gender-passport-of-the-community')) {
    navigation.push(
      leaf(
        'gender-passport-of-the-community',
        labels.passport,
        `${root}/gender-passport-of-the-community`,
      ),
    )
  }

  const policyChildren: GenderEqualityNavigationItem[] = []
  if (sections.has('videos') || content.relatedDocuments.length > 0) {
    policyChildren.push(
      leaf(
        'gender-oriented-budgeting',
        labels.budgeting,
        `${root}/community-gender-equality-policy/gender-oriented-budgeting`,
      ),
    )
  }
  const policyLeaves = [
    ['action-plan-to-improve-gender-equality', labels.action],
    ['gender-accessibility-audit', labels.audit],
    [
      'european-charter-for-equality-between-women-and-men-in-the-life-of-local-communities',
      labels.charter,
    ],
    [
      'government-support-for-citizens-initiatives-aimed-at-achieving-gender-equality',
      labels.initiatives,
    ],
  ] as const
  for (const [key, label] of policyLeaves) {
    if (sections.has(key)) {
      policyChildren.push(
        leaf(key, label, `${root}/community-gender-equality-policy/${key}`),
      )
    }
  }
  if (policyChildren.length > 0) {
    navigation.push({
      key: 'community-gender-equality-policy',
      label: labels.policy,
      path: policyChildren[0]?.path ?? root,
      children: policyChildren,
    })
  }

  if (content.relatedNews.length > 0) {
    navigation.push(leaf('news', labels.news, `${root}/news`))
  }
  if (sections.has('useful-resources')) {
    navigation.push(
      leaf('useful-resources', labels.resources, `${root}/useful-resources`),
    )
  }
  return navigation
}

export const flattenGenderEqualityNavigation = (
  navigation: readonly GenderEqualityNavigationItem[],
): readonly GenderEqualityNavigationItem[] =>
  navigation.flatMap((item) => [item, ...item.children])
