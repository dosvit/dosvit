import { isIP } from 'node:net'
import { LegacySourceCollectorError } from './collector-error'

export const isMysqlTlsServerName = (name: string): boolean =>
  name.length <= 253 &&
  isIP(name) === 0 &&
  name
    .split('.')
    .every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/iu.test(label))

export const readMysqlTlsServerName = (
  host: string,
  prefix: string,
  sshConfigured: boolean,
): string | undefined => {
  const setting = `${prefix}_TLS_SERVER_NAME`
  const serverName = process.env[setting]
  if (isMysqlTlsServerName(serverName ?? host)) return serverName
  const sshOption = sshConfigured
    ? ` For an SSH-forwarded database without MySQL TLS, use ${prefix}_TLS_MODE=disabled.`
    : ''
  throw new LegacySourceCollectorError(
    'MYSQL_COLLECTOR_TLS_HOSTNAME_REQUIRED',
    `Set ${setting} to the DNS name on the MySQL certificate.${sshOption}`,
  )
}
