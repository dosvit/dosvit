import { createConnection as openTcpConnection } from 'node:net'
import { PassThrough } from 'node:stream'
import { createConnection } from 'mysql2'
import { afterEach, expect, it, vi } from 'vitest'
import { captureCoreSnapshot } from '../municipality-transfer/core-snapshot'
import { mysqlConfiguration } from '../municipality-transfer/mysql-snapshot'
import { TransferError } from '../municipality-transfer/transfer-model'
import { openMysqlSshTunnel } from './mysql-ssh-tunnel'
import { createMysql2SnapshotConnection } from './mysql2-connection'

vi.mock('node:net', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:net')>()),
  createConnection: vi.fn(),
}))
vi.mock('mysql2', () => ({ createConnection: vi.fn() }))
vi.mock('./mysql-ssh-tunnel', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./mysql-ssh-tunnel')>()),
  openMysqlSshTunnel: vi.fn(),
}))

afterEach(() => {
  vi.unstubAllEnvs()
  vi.clearAllMocks()
})

it('reports a rejected Core login without copying the server error text', async () => {
  const prefix = 'DOSVIT_TEST_MYSQL'
  vi.stubEnv(`${prefix}_HOST`, '127.0.0.1')
  vi.stubEnv(`${prefix}_TLS_MODE`, 'disabled')
  vi.stubEnv(`${prefix}_USER`, 'fixture')
  vi.stubEnv(`${prefix}_PASSWORD`, 'fixture')
  const rawError = Object.assign(
    new Error('Access denied for private-account at private-host'),
    {
      code: 'ER_ACCESS_DENIED_ERROR',
    },
  )
  const destroy = vi.fn()
  vi.mocked(createConnection).mockReturnValue({
    connect: (callback: (error: Error) => void) => callback(rawError),
    destroy,
  } as unknown as ReturnType<typeof createConnection>)
  const result = await captureCoreSnapshot({
    municipalityKey: 'fixture-hromada',
    core: { database: 'coreapi', mysqlEnvPrefix: prefix },
  }).catch((error: unknown) => error)
  expect(result).toBeInstanceOf(TransferError)
  expect(result).toHaveProperty(
    'message',
    `Legacy Core connection using ${prefix}. MySQL rejected authentication (ER_ACCESS_DENIED_ERROR). Check the configured user, password, and the account's allowed client hosts`,
  )
  expect(destroy).toHaveBeenCalledOnce()
})

it('keeps identity verification explicit when the SSH target is an IP', async () => {
  const prefix = 'DOSVIT_CORE_MYSQL'
  vi.stubEnv(`${prefix}_HOST`, '192.0.2.20')
  vi.stubEnv(`${prefix}_SSH_HOST`, 'bastion.example')
  vi.stubEnv(`${prefix}_TLS_MODE`, 'verify-identity')
  vi.stubEnv(`${prefix}_TLS_SERVER_NAME`, undefined)
  vi.stubEnv(`${prefix}_TLS_CA_PATH`, undefined)
  vi.stubEnv(`${prefix}_USER`, 'fixture')
  vi.stubEnv(`${prefix}_PASSWORD`, 'fixture')
  await expect(mysqlConfiguration('coreapi', prefix)).rejects.toThrow(
    'Set DOSVIT_CORE_MYSQL_TLS_SERVER_NAME to the DNS name on the MySQL certificate.',
  )
  vi.stubEnv(`${prefix}_TLS_SERVER_NAME`, 'db.example')
  await expect(mysqlConfiguration('coreapi', prefix)).resolves.toMatchObject({
    host: '192.0.2.20',
    tls: { mode: 'verify-identity', serverName: 'db.example' },
    sshTunnel: { host: 'bastion.example' },
  })
})

it.each(['direct', 'ssh'] as const)(
  'dials the IP and verifies the DNS name over %s',
  async (transport) => {
    const stream = Object.assign(new PassThrough(), {
      setNoDelay: vi.fn().mockReturnThis(),
      setKeepAlive: vi.fn().mockReturnThis(),
    })
    vi.mocked(openTcpConnection).mockReturnValue(
      stream as unknown as ReturnType<typeof openTcpConnection>,
    )
    vi.mocked(openMysqlSshTunnel).mockReturnValue(stream)
    vi.mocked(createConnection).mockReturnValue({
      on: vi.fn(),
      connect: (callback: () => void) => callback(),
      end: (callback: () => void) => {
        stream.destroy()
        callback()
      },
    } as unknown as ReturnType<typeof createConnection>)
    const endpoint = { host: '192.0.2.20', port: 3307 }
    const ssh = { host: 'bastion.example' }
    const connection = await createMysql2SnapshotConnection({
      ...endpoint,
      user: 'fixture',
      password: 'fictional',
      database: 'coreapi',
      connectTimeoutMs: 1000,
      sshTunnel: transport === 'ssh' ? ssh : undefined,
      tls: { mode: 'verify-identity', serverName: 'db.example' },
    })
    try {
      if (transport === 'ssh') {
        expect(openMysqlSshTunnel).toHaveBeenCalledWith(
          expect.objectContaining(endpoint),
          ssh,
        )
        expect(openTcpConnection).not.toHaveBeenCalled()
      } else {
        expect(openTcpConnection).toHaveBeenCalledWith(
          endpoint.port,
          endpoint.host,
        )
        expect(openMysqlSshTunnel).not.toHaveBeenCalled()
      }
      expect(createConnection).toHaveBeenCalledWith(
        expect.objectContaining({
          host: 'db.example',
          stream,
          ssl: expect.objectContaining({
            verifyIdentity: true,
            rejectUnauthorized: true,
          }),
        }),
      )
    } finally {
      await connection.close()
    }
  },
)
