import { spawn } from 'node:child_process'
import { isIP } from 'node:net'
import { Duplex } from 'node:stream'
import { LegacySourceCollectorError } from './collector-error'
import type {
  LegacyMysqlConnectionConfig,
  LegacyMysqlSshTunnel,
} from './collector-model'

const hostName = (host: string) =>
  isIP(host) !== 0 || /^[a-z0-9_][a-z0-9_.-]{0,252}$/iu.test(host)

export const readMysqlSshTunnel = (
  prefix: string,
  environment: Readonly<Record<string, string | undefined>> = process.env,
): LegacyMysqlSshTunnel | undefined => {
  const host = environment[`${prefix}_SSH_HOST`]
  const rawPort = environment[`${prefix}_SSH_PORT`]
  const user = environment[`${prefix}_SSH_USER`]
  const identityFile = environment[`${prefix}_SSH_IDENTITY_FILE`]
  if (!host && !rawPort && !user && !identityFile) return undefined
  const port = rawPort === undefined ? undefined : Number(rawPort)
  if (
    !host ||
    !hostName(host) ||
    (rawPort !== undefined &&
      (!/^\d{1,5}$/u.test(rawPort) || !port || port > 65_535)) ||
    (user !== undefined && !/^[a-z0-9_.@-]+$/iu.test(user))
  ) {
    throw new LegacySourceCollectorError(
      'MYSQL_SSH_CONFIG_INVALID',
      `Check ${prefix}_SSH_HOST, ${prefix}_SSH_PORT and ${prefix}_SSH_USER`,
    )
  }
  return {
    host,
    ...(port === undefined ? {} : { port }),
    ...(user ? { user } : {}),
    ...(identityFile ? { identityFile } : {}),
  }
}

export const mysqlSshConnectionLost = () =>
  new LegacySourceCollectorError(
    'MYSQL_SSH_FORWARD_FAILED',
    'Could not reach MySQL through SSH. Check bastion access, known_hosts, and MySQL reachability from the bastion',
  )

export const openMysqlSshTunnel = (
  database: Pick<LegacyMysqlConnectionConfig, 'host' | 'port'>,
  tunnel: LegacyMysqlSshTunnel,
): Duplex => {
  if (!hostName(database.host) || !hostName(tunnel.host)) {
    throw new LegacySourceCollectorError(
      'MYSQL_SSH_CONFIG_INVALID',
      'Invalid MySQL or SSH host for forwarding',
    )
  }
  const destination =
    isIP(database.host) === 6 ? `[${database.host}]` : database.host
  const child = spawn(
    'ssh',
    [
      '-T',
      '-o',
      'BatchMode=yes',
      '-o',
      'StrictHostKeyChecking=yes',
      '-o',
      'ConnectTimeout=10',
      '-o',
      'ServerAliveInterval=15',
      '-o',
      'ServerAliveCountMax=3',
      ...(tunnel.port === undefined ? [] : ['-p', String(tunnel.port)]),
      ...(tunnel.user ? ['-l', tunnel.user] : []),
      ...(tunnel.identityFile ? ['-i', tunnel.identityFile] : []),
      '-W',
      `${destination}:${database.port}`,
      '--',
      tunnel.host,
    ],
    { stdio: ['pipe', 'pipe', 'ignore'] },
  )

  const stream = new Duplex({
    allowHalfOpen: false,
    read() {
      child.stdout.resume()
    },
    write(chunk, encoding, done) {
      child.stdin.write(chunk, encoding, done)
    },
    final(done) {
      child.stdin.end(done)
    },
    destroy(error, done) {
      if (child.exitCode === null && child.signalCode === null) child.kill()
      child.stdin.destroy()
      child.stdout.destroy()
      done(error)
    },
  })
  child.stdout.pause()
  child.stdout.on('data', (chunk: Buffer) => {
    if (!stream.push(chunk)) child.stdout.pause()
  })
  child.stdout.once('end', () => stream.push(null))
  child.stdout.on('error', () => stream.destroy(mysqlSshConnectionLost()))
  child.stdin.on('error', () => stream.destroy(mysqlSshConnectionLost()))
  child.once('error', () =>
    stream.destroy(
      new LegacySourceCollectorError(
        'MYSQL_SSH_START_FAILED',
        'Could not start OpenSSH. Check that ssh is installed and available on PATH',
      ),
    ),
  )
  child.once('exit', (code) => {
    if (code !== 0) stream.destroy(mysqlSshConnectionLost())
  })
  return stream
}
