import { readFile } from 'node:fs/promises'
import { LegacySourceCollectorError } from '../mysql-source-collector/collector-error'
import type { LegacyMysqlConnectionConfig } from '../mysql-source-collector/collector-model'
import { readMysqlSshTunnel } from '../mysql-source-collector/mysql-ssh-tunnel'
import { readMysqlTlsServerName } from '../mysql-source-collector/mysql-tls-identity'
import {
  createMysql2SnapshotConnection,
  type MysqlSnapshotConnection,
} from '../mysql-source-collector/mysql2-connection'
import { requiredEnvironment, TransferError } from './transfer-model'

export const queryTimeoutMs = 60_000

const mysqlFailureCode = (error: unknown): string => {
  const code =
    error instanceof Error && 'code' in error ? error.code : undefined
  return typeof code === 'string' && /^[A-Z][A-Z0-9_]{0,63}$/u.test(code)
    ? ` (${code})`
    : ''
}

export const mysqlConfiguration = async (
  database: string,
  prefix: string,
): Promise<LegacyMysqlConnectionConfig> => {
  const connectionPrefix =
    prefix === 'DOSVIT_CORE_MYSQL' && !process.env.DOSVIT_CORE_MYSQL_HOST
      ? 'DOSVIT_MYSQL'
      : prefix
  const host = requiredEnvironment(`${connectionPrefix}_HOST`)
  const mode = requiredEnvironment(`${connectionPrefix}_TLS_MODE`)
  const caPath = process.env[`${connectionPrefix}_TLS_CA_PATH`]
  const sshTunnel = readMysqlSshTunnel(connectionPrefix)
  if (
    mode === 'disabled' &&
    !sshTunnel &&
    !['127.0.0.1', '::1', 'localhost'].includes(host)
  ) {
    throw new TransferError(
      'MySQL without TLS requires SSH forwarding or a loopback connection',
    )
  }
  if (mode !== 'disabled' && mode !== 'verify-identity') {
    throw new TransferError(`Invalid ${connectionPrefix}_TLS_MODE`)
  }
  const serverName =
    mode === 'verify-identity'
      ? readMysqlTlsServerName(host, connectionPrefix, Boolean(sshTunnel))
      : undefined
  const port = Number(process.env[`${connectionPrefix}_PORT`] ?? '3306')
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new TransferError(`Invalid ${connectionPrefix}_PORT`)
  }
  return {
    host,
    port,
    user: requiredEnvironment(`${prefix}_USER`),
    password: requiredEnvironment(`${prefix}_PASSWORD`),
    database,
    connectTimeoutMs: 10_000,
    sshTunnel,
    tls:
      mode === 'disabled'
        ? { mode }
        : {
            mode,
            serverName,
            ...(caPath
              ? { certificateAuthority: await readFile(caPath, 'utf8') }
              : {}),
          },
  }
}

export const withMysqlSnapshot = async <Result>(
  config: LegacyMysqlConnectionConfig,
  read: (connection: MysqlSnapshotConnection) => Promise<Result>,
  source = 'Legacy MySQL',
): Promise<Result> => {
  const connection = await createMysql2SnapshotConnection(config).catch(
    (error: unknown) => {
      throw new TransferError(
        `${source}. ${error instanceof LegacySourceCollectorError ? error.message : `Could not connect to MySQL${mysqlFailureCode(error)}`}`,
      )
    },
  )
  let phase = 'Opening the read-only snapshot'
  let result: Result
  try {
    await connection.queryRows("SET time_zone = '+00:00'", [], queryTimeoutMs)
    await connection.queryRows(
      'SET SESSION TRANSACTION ISOLATION LEVEL REPEATABLE READ',
      [],
      queryTimeoutMs,
    )
    await connection.queryRows(
      'SET SESSION TRANSACTION READ ONLY',
      [],
      queryTimeoutMs,
    )
    await connection.queryRows(
      'START TRANSACTION WITH CONSISTENT SNAPSHOT',
      [],
      queryTimeoutMs,
    )
    phase = 'Reading the snapshot'
    result = await read(connection)
  } catch (error) {
    // Disconnecting releases the read-only transaction. Preserve the read error
    // if the same connection failure also prevents a clean disconnect.
    await connection.close().catch(() => undefined)
    if (
      error instanceof TransferError ||
      error instanceof LegacySourceCollectorError
    )
      throw error
    throw new TransferError(
      `${source}. ${phase} failed${mysqlFailureCode(error)}`,
    )
  }
  await connection.close().catch((error: unknown) => {
    throw new TransferError(
      `${source}. Closing the snapshot failed${mysqlFailureCode(error)}`,
    )
  })
  return result
}

export const quoteIdentifier = (identifier: string): string =>
  `\`${identifier.replaceAll('`', '``')}\``
