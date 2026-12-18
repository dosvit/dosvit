import type {
  OpenBudgetClassifier,
  OpenBudgetPeriodKey,
} from '@dosvit/contracts/open-budget'

const addDecimals = (left: string, right: string): string => {
  const [leftInteger = '0', leftFraction = ''] = left.split('.')
  const [rightInteger = '0', rightFraction = ''] = right.split('.')
  const fractionLength = Math.max(leftFraction.length, rightFraction.length)
  const scale = 10n ** BigInt(fractionLength)
  const scaled = (integer: string, fraction: string): bigint =>
    BigInt(integer) * scale +
    BigInt(fraction.padEnd(fractionLength, '0') || '0')
  const total =
    scaled(leftInteger, leftFraction) + scaled(rightInteger, rightFraction)
  if (fractionLength === 0) {
    return total.toString()
  }
  const padded = total.toString().padStart(fractionLength + 1, '0')
  const integer = padded.slice(0, -fractionLength)
  const fraction = padded.slice(-fractionLength).replace(/0+$/u, '')
  return fraction.length > 0 ? `${integer}.${fraction}` : integer
}

export const formatOpenBudgetPeriod = (period: OpenBudgetPeriodKey): string =>
  `${period.year} · ${period.quarter} кв.`

export const formatOpenBudgetMoney = (
  value: string,
  currency = 'UAH',
): string => {
  const [integer = '0', fraction = ''] = value.split('.')
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/gu, '\u00a0')
  const suffix = currency === 'UAH' ? 'грн' : currency
  return `${grouped}${fraction.length > 0 ? `.${fraction}` : ''}\u00a0${suffix}`
}

export const sumOpenBudgetClassifier = (
  classifier: OpenBudgetClassifier,
  field: 'plan' | 'fact',
): string =>
  classifier.entries.reduce(
    (classifierTotal, entry) =>
      entry.values.reduce(
        (entryTotal, point) => addDecimals(entryTotal, point[field]),
        classifierTotal,
      ),
    '0',
  )
