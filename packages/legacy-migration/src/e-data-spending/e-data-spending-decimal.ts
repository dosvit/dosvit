const decimalPattern = /^(?:0|[1-9]\d*)(?:\.\d+)?$/u
const integerPattern = /^(?:0|[1-9]\d*)$/u

type DecimalParts = {
  readonly units: bigint
  readonly scale: number
}

const parts = (value: string): DecimalParts => {
  const [whole = '0', fraction = ''] = value.split('.')
  return { units: BigInt(`${whole}${fraction}`), scale: fraction.length }
}

const powerOfTen = (scale: number): bigint => BigInt(`1${'0'.repeat(scale)}`)

const format = ({ units, scale }: DecimalParts): string => {
  if (scale === 0) return units.toString()
  const padded = units.toString().padStart(scale + 1, '0')
  const whole = padded.slice(0, -scale)
  const fraction = padded.slice(-scale).replace(/0+$/u, '')
  return fraction.length === 0 ? whole : `${whole}.${fraction}`
}

export const isEDataSpendingSourceDecimal = (value: string): boolean =>
  value.length <= 64 && decimalPattern.test(value)

export const normalizeEDataSpendingSourceDecimal = (value: string): string =>
  format(parts(value))

export const decimalFromUahMinorUnits = (value: string): string | null => {
  if (value.length > 64 || !integerPattern.test(value)) return null
  return format({ units: BigInt(value), scale: 2 })
}

export const sumEDataSpendingSourceDecimals = (
  values: readonly string[],
): string => {
  const parsed = values.map(parts)
  const scale = parsed.reduce(
    (maximum, value) => Math.max(maximum, value.scale),
    0,
  )
  const units = parsed.reduce(
    (sum, value) =>
      sum + value.units * powerOfTen(Math.max(0, scale - value.scale)),
    0n,
  )
  return format({ units, scale })
}
