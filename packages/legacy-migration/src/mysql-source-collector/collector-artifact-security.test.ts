import { createHash, randomBytes } from 'node:crypto'
import {
  chmod,
  link,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  symlink,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'
import {
  maximumEncryptedCollectorArtifactBytes,
  parseEncryptedCollectorArtifact,
  recomputeEncryptedCollectorArtifactChecksum,
} from './collector-artifact-envelope'
import { purgeCollectorArtifact } from './collector-artifact-purge'
import {
  assertEncryptedCollectorArtifactSerializedSize,
  authenticateStoredCollectorArtifact,
  decryptStoredCollectorArtifactContent,
  preflightEncryptedCollectorArtifactOutput,
  writeEncryptedCollectorArtifact,
} from './collector-artifact-store'

const temporaryDirectories: string[] = []

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((directory) => rm(directory, { force: true, recursive: true })),
  )
})

const fixture = async () => {
  const directory = await mkdtemp(join(tmpdir(), 'dosvit-collector-artifact-'))
  temporaryDirectories.push(directory)
  const keyPath = join(directory, 'collector.key')
  const key = randomBytes(32)
  await writeFile(keyPath, key, { mode: 0o600 })
  return {
    directory,
    key,
    keyPath,
    outputPath: join(directory, 'budget-source.enc.json'),
    content:
      '{"citizenEmail":"private.person@example.invalid","record":"secret"}',
  }
}

const writeFixtureArtifact = async (
  value: Awaited<ReturnType<typeof fixture>>,
) =>
  writeEncryptedCollectorArtifact({
    outputPath: value.outputPath,
    keyPath: value.keyPath,
    content: value.content,
    contentKind: 'source-candidate',
    featureKey: 'budget-simulator',
    sourceVersion: '0.0.2-beta.4',
    encryptionKeyId: 'migration-export-key-2026-08',
    retentionPolicyId: 'approved-30-day-rehearsal',
    deleteAfter: '2026-09-01T00:00:00.000Z',
    now: new Date('2026-08-01T00:00:00.000Z'),
  })

const rewriteArtifact = async (
  path: string,
  artifact: ReturnType<typeof parseEncryptedCollectorArtifact>,
): Promise<void> => {
  await writeFile(path, `${JSON.stringify(artifact)}\n`, { mode: 0o600 })
}

describe('encrypted legacy MySQL collector artifacts', () => {
  it('uses one final stored-artifact size boundary for writers and readers', () => {
    expect(() =>
      assertEncryptedCollectorArtifactSerializedSize(
        maximumEncryptedCollectorArtifactBytes,
      ),
    ).not.toThrow()
    expect(() =>
      assertEncryptedCollectorArtifactSerializedSize(
        maximumEncryptedCollectorArtifactBytes + 1,
      ),
    ).toThrow(/exceeds the readable artifact boundary/)
  })

  it('publishes only authenticated ciphertext as an immutable mode-0600 file', async () => {
    const value = await fixture()
    const receipt = await writeFixtureArtifact(value)
    const raw = await readFile(value.outputPath, 'utf8')
    const artifact = parseEncryptedCollectorArtifact(JSON.parse(raw) as unknown)

    expect((await stat(value.outputPath)).mode & 0o777).toBe(0o600)
    expect(raw).not.toContain(value.content)
    expect(raw).not.toContain('private.person@example.invalid')
    expect(raw).not.toContain(value.key.toString('base64'))
    expect(artifact.metadata.artifactId).toBe(receipt.artifactId)
    expect(artifact.metadata.deletionSchedule).toEqual({
      format: 'dosvit-legacy-mysql-deletion-schedule/v1',
      retentionPolicyId: 'approved-30-day-rehearsal',
      deleteAfter: '2026-09-01T00:00:00.000Z',
      disposal: 'unlink-encrypted-artifact',
    })
    await expect(
      decryptStoredCollectorArtifactContent({
        artifactPath: value.outputPath,
        keyPath: value.keyPath,
      }),
    ).resolves.toBe(value.content)
    expect(
      (await readdir(value.directory)).filter((name) => name.endsWith('.tmp')),
    ).toEqual([])
  })

  it('never replaces an existing output and removes its encrypted temporary file', async () => {
    const value = await fixture()
    await writeFile(value.outputPath, 'pre-existing artifact', { mode: 0o600 })

    await expect(writeFixtureArtifact(value)).rejects.toMatchObject({
      code: 'MYSQL_COLLECTOR_OUTPUT_EXISTS',
    })
    expect(await readFile(value.outputPath, 'utf8')).toBe(
      'pre-existing artifact',
    )
    expect(
      (await readdir(value.directory)).filter((name) => name.endsWith('.tmp')),
    ).toEqual([])
  })

  it('rejects loose or symlinked key files before collection', async () => {
    const value = await fixture()
    await chmod(value.keyPath, 0o644)
    await expect(
      preflightEncryptedCollectorArtifactOutput({
        outputPath: value.outputPath,
        keyPath: value.keyPath,
      }),
    ).rejects.toMatchObject({ code: 'MYSQL_COLLECTOR_ENCRYPTION_KEY_INVALID' })

    await chmod(value.keyPath, 0o600)
    const symlinkPath = join(value.directory, 'collector-key-link')
    await symlink(value.keyPath, symlinkPath)
    await expect(
      preflightEncryptedCollectorArtifactOutput({
        outputPath: value.outputPath,
        keyPath: symlinkPath,
      }),
    ).rejects.toMatchObject({ code: 'MYSQL_COLLECTOR_ENCRYPTION_KEY_INVALID' })
  })

  it('rejects ciphertext tampering even when an attacker recomputes public checksums', async () => {
    const value = await fixture()
    await writeFixtureArtifact(value)
    const parsed = parseEncryptedCollectorArtifact(
      JSON.parse(await readFile(value.outputPath, 'utf8')) as unknown,
    )
    const ciphertext = Buffer.from(parsed.ciphertextBase64, 'base64')
    ciphertext[0] = (ciphertext[0] ?? 0) ^ 0xff
    const unsigned = {
      ...parsed,
      ciphertextBase64: ciphertext.toString('base64'),
      ciphertextSha256: createHash('sha256').update(ciphertext).digest('hex'),
    }
    const tampered = parseEncryptedCollectorArtifact({
      ...unsigned,
      artifactChecksum: recomputeEncryptedCollectorArtifactChecksum(unsigned),
    })
    await rewriteArtifact(value.outputPath, tampered)

    await expect(
      authenticateStoredCollectorArtifact({
        artifactPath: value.outputPath,
        keyPath: value.keyPath,
      }),
    ).rejects.toMatchObject({
      code: 'MYSQL_COLLECTOR_ARTIFACT_AUTHENTICATION_FAILED',
    })
  })

  it('rejects a rewritten deletion schedule even when public checksums are recomputed', async () => {
    const value = await fixture()
    await writeFixtureArtifact(value)
    const parsed = parseEncryptedCollectorArtifact(
      JSON.parse(await readFile(value.outputPath, 'utf8')) as unknown,
    )
    const metadata = {
      ...parsed.metadata,
      deletionSchedule: {
        ...parsed.metadata.deletionSchedule,
        deleteAfter: '2036-09-01T00:00:00.000Z',
      },
    }
    const unsigned = {
      ...parsed,
      metadata,
      metadataChecksum: checksumJson(metadata as unknown as JsonValue),
    }
    const tampered = parseEncryptedCollectorArtifact({
      ...unsigned,
      artifactChecksum: recomputeEncryptedCollectorArtifactChecksum(unsigned),
    })
    await rewriteArtifact(value.outputPath, tampered)

    await expect(
      authenticateStoredCollectorArtifact({
        artifactPath: value.outputPath,
        keyPath: value.keyPath,
      }),
    ).rejects.toMatchObject({
      code: 'MYSQL_COLLECTOR_ARTIFACT_AUTHENTICATION_FAILED',
    })
  })

  it('rejects a different valid key without exposing cryptographic errors', async () => {
    const value = await fixture()
    await writeFixtureArtifact(value)
    const wrongKeyPath = join(value.directory, 'wrong.key')
    await writeFile(wrongKeyPath, randomBytes(32), { mode: 0o600 })

    await expect(
      authenticateStoredCollectorArtifact({
        artifactPath: value.outputPath,
        keyPath: wrongKeyPath,
      }),
    ).rejects.toMatchObject({
      code: 'MYSQL_COLLECTOR_ARTIFACT_AUTHENTICATION_FAILED',
      message:
        'Collector artifact could not be authenticated with the supplied key',
    })
  })

  it('rejects loose or symlinked encrypted artifacts', async () => {
    const value = await fixture()
    await writeFixtureArtifact(value)
    await chmod(value.outputPath, 0o644)
    await expect(
      authenticateStoredCollectorArtifact({
        artifactPath: value.outputPath,
        keyPath: value.keyPath,
      }),
    ).rejects.toMatchObject({ code: 'MYSQL_COLLECTOR_ARTIFACT_INVALID' })

    await chmod(value.outputPath, 0o600)
    const artifactLink = join(value.directory, 'source-link.enc.json')
    await symlink(value.outputPath, artifactLink)
    await expect(
      authenticateStoredCollectorArtifact({
        artifactPath: artifactLink,
        keyPath: value.keyPath,
      }),
    ).rejects.toMatchObject({ code: 'MYSQL_COLLECTOR_ARTIFACT_INVALID' })
  })

  it('rejects a hard-linked encrypted artifact so purge cannot overstate deletion', async () => {
    const value = await fixture()
    await writeFixtureArtifact(value)
    await link(
      value.outputPath,
      join(value.directory, 'retained-copy.enc.json'),
    )

    await expect(
      authenticateStoredCollectorArtifact({
        artifactPath: value.outputPath,
        keyPath: value.keyPath,
      }),
    ).rejects.toMatchObject({ code: 'MYSQL_COLLECTOR_ARTIFACT_INVALID' })
  })
})

describe('collector artifact retention purge', () => {
  it('is dry-run by default and deletes only a due authenticated exact artifact after confirmation', async () => {
    const value = await fixture()
    await writeFixtureArtifact(value)
    const early = await purgeCollectorArtifact({
      artifactPath: value.outputPath,
      keyPath: value.keyPath,
      apply: false,
      now: new Date('2026-08-31T23:59:59.000Z'),
    })
    expect(early).toMatchObject({ mode: 'dry-run', status: 'retained' })
    await expect(
      purgeCollectorArtifact({
        artifactPath: value.outputPath,
        keyPath: value.keyPath,
        apply: true,
        confirmation: early.requiredConfirmation,
        now: new Date('2026-08-31T23:59:59.000Z'),
      }),
    ).rejects.toMatchObject({ code: 'MYSQL_COLLECTOR_PURGE_NOT_DUE' })

    const due = await purgeCollectorArtifact({
      artifactPath: value.outputPath,
      keyPath: value.keyPath,
      apply: false,
      now: new Date('2026-09-01T00:00:00.000Z'),
    })
    expect(due).toMatchObject({ mode: 'dry-run', status: 'eligible' })
    await expect(
      purgeCollectorArtifact({
        artifactPath: value.outputPath,
        keyPath: value.keyPath,
        apply: true,
        confirmation: `${due.requiredConfirmation}-wrong`,
        now: new Date('2026-09-01T00:00:00.000Z'),
      }),
    ).rejects.toMatchObject({
      code: 'MYSQL_COLLECTOR_PURGE_CONFIRMATION_INVALID',
    })

    const applied = await purgeCollectorArtifact({
      artifactPath: value.outputPath,
      keyPath: value.keyPath,
      apply: true,
      confirmation: due.requiredConfirmation,
      now: new Date('2026-09-01T00:00:00.000Z'),
    })
    expect(applied).toMatchObject({ mode: 'apply', status: 'purged' })
    await expect(stat(value.outputPath)).rejects.toMatchObject({
      code: 'ENOENT',
    })
    expect(
      (await readdir(value.directory)).filter((name) =>
        name.includes('.purge-'),
      ),
    ).toEqual([])
  })
})
