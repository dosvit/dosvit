export type UkrainianPluralForms = Readonly<{
  one: string
  few: string
  many: string
  other?: string
}>

const pluralRules = new Intl.PluralRules('uk-UA')

/**
 * Selects the word or phrase that follows a cardinal number in Ukrainian.
 * Feature-owned copy supplies the grammatical forms for its specific context.
 */
export function ukrainianPlural(
  count: number,
  forms: UkrainianPluralForms,
): string {
  switch (pluralRules.select(count)) {
    case 'one':
      return forms.one
    case 'few':
      return forms.few
    case 'many':
      return forms.many
    default:
      return forms.other ?? forms.many
  }
}
