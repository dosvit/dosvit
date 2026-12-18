const canonicalParts = (value: string): readonly [string, string] => {
  const [integer = '0', fraction = ''] = value.split('.')
  return [integer, fraction]
}

export const addOpenBudgetDecimals = (left: string, right: string): string => {
  const [leftInteger, leftFraction] = canonicalParts(left)
  const [rightInteger, rightFraction] = canonicalParts(right)
  const fractionLength = Math.max(leftFraction.length, rightFraction.length)
  const scale = 10n ** BigInt(fractionLength)
  const toScaled = (integer: string, fraction: string): bigint =>
    BigInt(integer) * scale +
    BigInt(fraction.padEnd(fractionLength, '0') || '0')
  const total =
    toScaled(leftInteger, leftFraction) + toScaled(rightInteger, rightFraction)
  if (fractionLength === 0) {
    return total.toString()
  }
  const padded = total.toString().padStart(fractionLength + 1, '0')
  const integer = padded.slice(0, -fractionLength)
  const fraction = padded.slice(-fractionLength).replace(/0+$/u, '')
  return fraction.length > 0 ? `${integer}.${fraction}` : integer
}

export const compareOpenBudgetDecimals = (
  left: string,
  right: string,
): number => {
  const [leftInteger, leftFraction] = canonicalParts(left)
  const [rightInteger, rightFraction] = canonicalParts(right)
  if (leftInteger.length !== rightInteger.length) {
    return leftInteger.length - rightInteger.length
  }
  const integers = leftInteger.localeCompare(rightInteger)
  if (integers !== 0) {
    return integers
  }
  const length = Math.max(leftFraction.length, rightFraction.length)
  return leftFraction
    .padEnd(length, '0')
    .localeCompare(rightFraction.padEnd(length, '0'))
}
