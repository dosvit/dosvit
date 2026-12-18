const decimalPattern = /^(?:0|[1-9]\d*)(?:\.\d+)?$/u

export const isCanonicalOpenBudgetDecimal = (value: string): boolean =>
  value.length <= 128 && decimalPattern.test(value)

type DecimalParts = {
  readonly units: bigint
  readonly scale: number
}

const parts = (value: string): DecimalParts => {
  const [whole = '0', fraction = ''] = value.split('.')
  return {
    units: BigInt(`${whole}${fraction}`),
    scale: fraction.length,
  }
}

const powerOfTen = (scale: number): bigint => BigInt(`1${'0'.repeat(scale)}`)

const format = ({ units, scale }: DecimalParts): string => {
  if (scale === 0) {
    return units.toString()
  }
  const padded = units.toString().padStart(scale + 1, '0')
  const whole = padded.slice(0, -scale)
  const fraction = padded.slice(-scale).replace(/0+$/u, '')
  return fraction.length === 0 ? whole : `${whole}.${fraction}`
}

/** Exact non-negative decimal addition; JavaScript Number is never involved. */
export const sumOpenBudgetDecimals = (values: readonly string[]): string => {
  const parsed = values.map(parts)
  const scale = parsed.reduce(
    (maximum, value) => Math.max(maximum, value.scale),
    0,
  )
  const units = parsed.reduce(
    (sum, value) =>
      sum + value.units * powerOfTen(Math.max(0, scale - value.scale)),
    BigInt(0),
  )
  return format({ units, scale })
}

export const normalizeOpenBudgetDecimal = (value: string): string =>
  format(parts(value))
