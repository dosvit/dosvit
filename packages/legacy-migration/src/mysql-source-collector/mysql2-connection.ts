import { createConnection as openTcpConnection } from 'node:net'
import type { Duplex } from 'node:stream'
import {
  type Connection,
  type ConnectionOptions,
  createConnection,
  type QueryError,
} from 'mysql2'

import { LegacySourceCollectorError } from './collector-error'
import type { LegacyMysqlConnectionConfig } from './collector-model'
import { mysqlSshConnectionLost, openMysqlSshTunnel } from './mysql-ssh-tunnel'

export type MysqlQueryRow = Readonly<Record<string, unknown>>

export type MysqlSnapshotConnection = {
  readonly queryRows: (
    sql: string,
    parameters: readonly unknown[],
    timeoutMs: number,
  ) => Promise<readonly MysqlQueryRow[]>
  readonly streamRows: (
    sql: string,
    parameters: readonly unknown[],
    timeoutMs: number,
  ) => AsyncIterable<MysqlQueryRow>
  readonly close: () => Promise<void>
}

export type MysqlSnapshotConnectionFactory = (
  config: LegacyMysqlConnectionConfig,
) => Promise<MysqlSnapshotConnection>

const connect = (connection: Connection): Promise<void> =>
  new Promise((resolve, reject) => {
    connection.connect((error: QueryError | null) => {
      if (error) reject(error)
      else resolve()
    })
  })

const end = (connection: Connection): Promise<void> =>
  new Promise((resolve, reject) => {
    connection.end((error?: QueryError) => {
      if (error) reject(error)
      else resolve()
    })
  })

const waitForTunnelClose = async (tunnel: Duplex): Promise<void> => {
  if (tunnel.closed) return
  // mysql2 acknowledges end() before writing QUIT. Let MySQL close the
  // forwarding stream after it receives QUIT, with a bound for a stalled peer.
  await new Promise<void>((resolve) => {
    const timeout = setTimeout(() => tunnel.destroy(), 1_000)
    tunnel.once('close', () => {
      clearTimeout(timeout)
      resolve()
    })
  })
}

const queryRows = (
  connection: Connection,
  sql: string,
  parameters: readonly unknown[],
  timeoutMs: number,
): Promise<readonly MysqlQueryRow[]> =>
  new Promise((resolve, reject) => {
    connection.query(
      { sql, values: [...parameters], timeout: timeoutMs },
      (error, results) => {
        if (error) {
          reject(error)
          return
        }
        resolve(
          Array.isArray(results) ? (results as readonly MysqlQueryRow[]) : [],
        )
      },
    )
  })

const streamRows = async function* (
  connection: Connection,
  sql: string,
  parameters: readonly unknown[],
  timeoutMs: number,
): AsyncIterable<MysqlQueryRow> {
  const query = connection.query({
    sql,
    values: [...parameters],
    timeout: timeoutMs,
  })
  const stream = query.stream({ highWaterMark: 32 })
  for await (const row of stream) {
    yield row as MysqlQueryRow
  }
}

const connectionOptions = (
  config: LegacyMysqlConnectionConfig,
): ConnectionOptions => ({
  host:
    config.tls.mode === 'verify-identity'
      ? (config.tls.serverName ?? config.host)
      : config.host,
  port: config.port,
  user: config.user,
  password: config.password,
  database: config.database,
  connectTimeout: config.connectTimeoutMs,
  charset: 'utf8mb4',
  timezone: 'Z',
  dateStrings: true,
  jsonStrings: config.jsonStrings ?? false,
  supportBigNumbers: true,
  bigNumberStrings: true,
  multipleStatements: false,
  rowsAsArray: false,
  ...(config.tls.mode === 'verify-identity'
    ? {
        ssl: {
          minVersion: 'TLSv1.2',
          rejectUnauthorized: true,
          verifyIdentity: true,
          ...(config.tls.certificateAuthority
            ? { ca: config.tls.certificateAuthority }
            : {}),
        },
      }
    : {}),
})

const mysqlConnectionFailure = (error: unknown) => {
  const code =
    error instanceof Error && 'code' in error ? error.code : undefined
  switch (code) {
    case 'ER_ACCESS_DENIED_ERROR':
    case 'ER_ACCESS_DENIED_NO_PASSWORD_ERROR':
      return new LegacySourceCollectorError(
        code,
        `MySQL rejected authentication (${code}). Check the configured user, password, and the account's allowed client hosts`,
      )
    case 'ER_DBACCESS_DENIED_ERROR':
      return new LegacySourceCollectorError(
        code,
        `The MySQL account lacks access to the configured database (${code})`,
      )
    case 'ER_BAD_DB_ERROR':
      return new LegacySourceCollectorError(
        code,
        `The configured MySQL database does not exist (${code})`,
      )
    default:
      return undefined
  }
}

export const createMysql2SnapshotConnection: MysqlSnapshotConnectionFactory =
  async (config) => {
    const tunnel = config.sshTunnel
      ? openMysqlSshTunnel(config, config.sshTunnel)
      : undefined
    const options = connectionOptions(config)
    // mysql2 uses host as the certificate name. If it differs from the actual
    // database endpoint, supply the TCP socket so the connection still dials it.
    const directSocket =
      !tunnel && options.host !== config.host
        ? openTcpConnection(config.port, config.host)
            .setNoDelay(true)
            .setKeepAlive(true)
        : undefined
    const stream = tunnel ?? directSocket
    let connection: Connection | undefined
    let tunnelError: Error | undefined
    try {
      connection = createConnection({
        ...options,
        ...(stream ? { stream } : {}),
      })
      if (tunnel)
        connection.on('error', (error: Error) => {
          tunnelError = error
        })
      await connect(connection)
    } catch (error) {
      connection?.destroy()
      stream?.destroy()
      const failure = mysqlConnectionFailure(error)
      if (failure) throw failure
      if (
        tunnel &&
        error instanceof Error &&
        'code' in error &&
        [
          'PROTOCOL_CONNECTION_LOST',
          'ECONNRESET',
          'EPIPE',
          'ETIMEDOUT',
        ].includes(String(error.code))
      ) {
        throw mysqlSshConnectionLost()
      }
      throw error
    }
    let timedOut = false
    const abortTimedOutQuery = (error: unknown): never => {
      if (
        error instanceof Error &&
        'code' in error &&
        error.code === 'PROTOCOL_SEQUENCE_TIMEOUT'
      ) {
        timedOut = true
        // MySQL can still be running the timed-out command. A queued QUIT would
        // wait behind it, so close the connection and release the transaction.
        connection.destroy()
        stream?.destroy()
      }
      throw error
    }
    return {
      queryRows: async (sql, parameters, timeoutMs) => {
        if (tunnelError) throw tunnelError
        return queryRows(connection, sql, parameters, timeoutMs).catch(
          abortTimedOutQuery,
        )
      },
      streamRows: async function* (sql, parameters, timeoutMs) {
        if (tunnelError) throw tunnelError
        try {
          yield* streamRows(connection, sql, parameters, timeoutMs)
        } catch (error) {
          abortTimedOutQuery(error)
        }
      },
      close: async () => {
        try {
          if (!tunnelError && !timedOut) {
            await end(connection)
            if (tunnel) await waitForTunnelClose(tunnel)
          }
        } finally {
          tunnel?.destroy()
        }
      },
    }
  }
