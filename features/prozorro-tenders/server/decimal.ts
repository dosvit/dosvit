const splitDecimal = (value: string): readonly [bigint, number] => {
  const [integer = '0', fraction = ''] = value.split('.')
  return [BigInt(`${integer}${fraction}`), fraction.length]
}

const scaleInteger = (value: bigint, from: number, to: number): bigint =>
  value * 10n ** BigInt(to - from)

export const compareProzorroDecimals = (
  left: string,
  right: string,
): number => {
  const [leftValue, leftScale] = splitDecimal(left)
  const [rightValue, rightScale] = splitDecimal(right)
  const scale = Math.max(leftScale, rightScale)
  const difference =
    scaleInteger(leftValue, leftScale, scale) -
    scaleInteger(rightValue, rightScale, scale)
  return difference < 0n ? -1 : difference > 0n ? 1 : 0
}

export const addProzorroDecimals = (left: string, right: string): string => {
  const [leftValue, leftScale] = splitDecimal(left)
  const [rightValue, rightScale] = splitDecimal(right)
  const scale = Math.max(leftScale, rightScale)
  const sum =
    scaleInteger(leftValue, leftScale, scale) +
    scaleInteger(rightValue, rightScale, scale)
  if (scale === 0) {
    return sum.toString()
  }
  const padded = sum.toString().padStart(scale + 1, '0')
  const integer = padded.slice(0, -scale)
  const fraction = padded.slice(-scale).replace(/0+$/u, '')
  return fraction ? `${integer}.${fraction}` : integer
}
