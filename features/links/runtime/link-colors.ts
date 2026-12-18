import type { LinksColorToken } from '@dosvit/contracts/links'

/**
 * Exact colors behind the beta.2/beta.3 semantic tokens. Data keeps the token
 * while presentation remains centralized and safe from arbitrary CSS values.
 */
export const linkColorValues = {
  GreyLight: '#e1e4e6',
  GreyDark: '#283d3b',
  PinkDark: '#89023e',
  RedLight: '#c33c54',
  RedBright: '#bf1a2f',
  RedSemi: '#773344',
  Orange: '#f75c03',
  Green: '#20bf55',
  GreenLight: '#4cb944',
  GreenSoft: '#00b9ae',
  GreenDark: '#196b58',
  BlueGreen: '#24798a',
  BrightBlue: '#3066be',
  BlueSemi: '#235789',
  BlueLight: '#2589bd',
  BlueDark: '#1f2041',
  BrownLight: '#8a3324',
  Blue: '#33b8ff',
  Brown: '#5b4b49',
  OrangeDark: '#931621',
} as const satisfies Readonly<Record<LinksColorToken, string>>
