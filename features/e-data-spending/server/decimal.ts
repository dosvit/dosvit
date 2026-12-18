const decimalPattern = /^(?:0|[1-9]\d*)(?:\.\d+)?$/u

const splitDecimal = (value: string): readonly [bigint, number] => {
  const [integer = '0', fraction = ''] = value.split('.')
  return [BigInt(`${integer}${fraction}`), fraction.length]
}

export const canonicalizeEDataSpendingDecimal = (raw: string): string => {
  const value = raw.trim()
  if (!decimalPattern.test(value) || value.length > 64) {
    throw new Error('E-data Spending amount is not a canonical decimal token.')
  }
  const [integer = '0', fraction = ''] = value.split('.')
  const canonicalFraction = fraction.replace(/0+$/u, '')
  return canonicalFraction ? `${integer}.${canonicalFraction}` : integer
}

export const compareEDataSpendingDecimals = (
  left: string,
  right: string,
): number => {
  const [leftValue, leftScale] = splitDecimal(left)
  const [rightValue, rightScale] = splitDecimal(right)
  const scale = Math.max(leftScale, rightScale)
  const difference =
    leftValue * 10n ** BigInt(scale - leftScale) -
    rightValue * 10n ** BigInt(scale - rightScale)
  return difference < 0n ? -1 : difference > 0n ? 1 : 0
}

export const addEDataSpendingDecimals = (
  left: string,
  right: string,
): string => {
  const [leftValue, leftScale] = splitDecimal(left)
  const [rightValue, rightScale] = splitDecimal(right)
  const scale = Math.max(leftScale, rightScale)
  const sum =
    leftValue * 10n ** BigInt(scale - leftScale) +
    rightValue * 10n ** BigInt(scale - rightScale)
  if (scale === 0) {
    return sum.toString()
  }
  const padded = sum.toString().padStart(scale + 1, '0')
  return canonicalizeEDataSpendingDecimal(
    `${padded.slice(0, -scale)}.${padded.slice(-scale)}`,
  )
}

export const decimalFromMinorUnits = (
  minorUnits: string,
  scale: number,
): string => {
  if (!/^\d+$/u.test(minorUnits) || !Number.isInteger(scale) || scale < 0) {
    throw new Error('E-data Spending minor units are invalid.')
  }
  if (scale === 0) {
    return canonicalizeEDataSpendingDecimal(minorUnits)
  }
  const padded = minorUnits.padStart(scale + 1, '0')
  return canonicalizeEDataSpendingDecimal(
    `${padded.slice(0, -scale)}.${padded.slice(-scale)}`,
  )
}
