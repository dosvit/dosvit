import { spawn } from 'node:child_process'
import { once } from 'node:events'
import {
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'
import { withExportWorkspace } from './export-workspace'

const scope = {
  municipalityId: '00000000-0000-4000-8000-000000000001',
  municipalityKey: 'fixture',
  features: [],
}

it('resumes immediately after Ctrl-C and protects the workspace while the first exporter is active', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dosvit-interrupted-export-'))
  const output = join(dir, 'fixture.tar')
  const work = join(dir, '.dosvit-export-fixture.tar')
  const lock = join(work, 'export.lock')
  const modulePath = fileURLToPath(
    new URL('./export-workspace.ts', import.meta.url),
  )
  const child = spawn(
    'bun',
    [
      '--no-env-file',
      '-e',
      `
      import { writeFile } from 'node:fs/promises'
      import { join } from 'node:path'
      import { withExportWorkspace } from ${JSON.stringify(modulePath)}
      await withExportWorkspace(process.env.TEST_OUTPUT, ${JSON.stringify(scope)}, process.env.TEST_DIRECTORY, async (directory) => {
        await writeFile(join(directory, 'saved.json'), 'saved content')
        console.log('workspace locked')
        await Bun.sleep(60_000)
      })
    `,
    ],
    {
      env: { ...process.env, TEST_OUTPUT: output, TEST_DIRECTORY: dir },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  )
  const exited = once(child, 'exit')
  try {
    const ready = await Promise.race([
      once(child.stdout, 'data').then(([chunk]) => String(chunk)),
      exited.then(() => ''),
    ])
    expect(ready).toContain('workspace locked')
    await expect(
      withExportWorkspace(output, scope, dir, async () => {
        throw new Error('Concurrent exporter entered locked workspace')
      }),
    ).rejects.toThrow('Export work is locked')

    child.kill('SIGINT')
    await exited
    await expect(lstat(lock)).rejects.toMatchObject({ code: 'ENOENT' })
    await withExportWorkspace(output, scope, dir, async (directory) => {
      expect(await readFile(join(directory, 'saved.json'), 'utf8')).toBe(
        'saved content',
      )
    })
  } finally {
    child.kill('SIGKILL')
    await rm(dir, { recursive: true, force: true })
  }
})

it('reclaims a PID lock written by the previous exporter only after its owner exits', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dosvit-legacy-export-lock-'))
  const output = join(dir, 'fixture.tar')
  const work = join(dir, '.dosvit-export-fixture.tar')
  const lock = join(work, 'export.lock')
  try {
    await mkdir(work, { mode: 0o700 })
    await writeFile(lock, `${process.pid}\n`)
    await expect(
      withExportWorkspace(output, scope, dir, async () => undefined),
    ).rejects.toThrow('Export work is locked')
    expect(await readFile(lock, 'utf8')).toBe(`${process.pid}\n`)

    const previous = spawn(process.execPath, ['-e', 'process.exit(0)'])
    const pid = previous.pid
    await once(previous, 'exit')
    expect(pid).toBeDefined()
    await writeFile(lock, `${pid}\n`)
    await withExportWorkspace(output, scope, dir, async () => {
      expect((await lstat(lock)).isDirectory()).toBe(true)
    })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
