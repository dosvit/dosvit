import { spawn } from 'node:child_process'
import { EventEmitter, once } from 'node:events'
import { PassThrough } from 'node:stream'
import { expect, it, vi } from 'vitest'
import { openMysqlSshTunnel, readMysqlSshTunnel } from './mysql-ssh-tunnel'

vi.mock('node:child_process', () => ({ spawn: vi.fn() }))

it('uses the connection prefix and supports an SSH config alias by itself', () => {
  const env = {
    DOSVIT_MYSQL_SSH_HOST: 'features',
    DOSVIT_CORE_MYSQL_SSH_HOST: 'core',
    DOSVIT_CORE_MYSQL_SSH_PORT: '2222',
    DOSVIT_CORE_MYSQL_SSH_USER: 'operator',
    DOSVIT_CORE_MYSQL_SSH_IDENTITY_FILE: '/tmp/test-key',
  }
  expect(readMysqlSshTunnel('DOSVIT_MYSQL', env)).toEqual({ host: 'features' })
  expect(readMysqlSshTunnel('DOSVIT_CORE_MYSQL', env)).toEqual({
    host: 'core',
    port: 2222,
    user: 'operator',
    identityFile: '/tmp/test-key',
  })
  expect(readMysqlSshTunnel('DOSVIT_MYSQL', {})).toBeUndefined()
  expect(() =>
    readMysqlSshTunnel('DOSVIT_MYSQL', { DOSVIT_MYSQL_SSH_PORT: '2222' }),
  ).toThrow('Check DOSVIT_MYSQL_SSH_HOST')
})

it('forwards bytes through OpenSSH and closes the child with the stream', async () => {
  const child = Object.assign(new EventEmitter(), {
    stdin: new PassThrough(),
    stdout: new PassThrough(),
    exitCode: null,
    signalCode: null,
    kill: vi.fn(),
  })
  vi.mocked(spawn).mockReturnValue(child as unknown as ReturnType<typeof spawn>)
  const tunnel = openMysqlSshTunnel(
    { host: 'fd00::1', port: 3306 },
    { host: 'bastion' },
  )
  expect(spawn).toHaveBeenCalledWith(
    'ssh',
    expect.arrayContaining([
      'BatchMode=yes',
      'StrictHostKeyChecking=yes',
      '-W',
      '[fd00::1]:3306',
      '--',
      'bastion',
    ]),
    { stdio: ['pipe', 'pipe', 'ignore'] },
  )
  const sent = once(child.stdin, 'data')
  tunnel.write('request')
  expect((await sent)[0].toString()).toBe('request')
  const received = once(tunnel, 'data')
  child.stdout.write('reply')
  expect((await received)[0].toString()).toBe('reply')
  const closed = once(tunnel, 'close')
  tunnel.destroy()
  await closed
  expect(child.kill).toHaveBeenCalledOnce()
})
