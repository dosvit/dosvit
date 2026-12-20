import { execFileSync } from 'node:child_process'
import {
  appendFileSync,
  copyFileSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

describe('self-hosting without a host Bun installation', () => {
  it('keeps the same credentials and operator settings across init and host changes', () => {
    const dir = mkdtempSync(join(tmpdir(), 'dosvit-init-'))
    try {
      const script = join(dir, 'selfhost.sh')
      const env = join(dir, '.env')
      copyFileSync(new URL('./selfhost.sh', import.meta.url), script)
      writeFileSync(
        join(dir, 'docker'),
        '#!/bin/sh\n[ "$1 $2" = "compose version" ]\n',
        { mode: 0o700 },
      )
      const init = (host: string) =>
        execFileSync('/bin/sh', [script, 'init', '--host', host], {
          cwd: dir,
          env: { PATH: `${dir}:/usr/bin:/bin` },
        })
      const read = () =>
        new Map(
          readFileSync(env, 'utf8')
            .split('\n')
            .filter((line) => line.includes('='))
            .map(
              (line) =>
                [
                  line.split('=')[0],
                  line.slice(line.indexOf('=') + 1),
                ] as const,
            ),
        )
      init('site.example.org')
      appendFileSync(env, 'DOSVIT_SMTP_HOST=mail.example.org\n')
      const first = read()
      expect(first.get('DOSVIT_PLATFORM_PASSWORD')).toBeTruthy()
      init('site.example.org')
      expect(read()).toEqual(first)
      init('new.example.org')
      const changed = read()
      expect(changed.get('DOSVIT_ADMIN_PUBLIC_ORIGIN')).toBe(
        'https://admin.new.example.org',
      )
      for (const [key, value] of first) {
        if (key && /PASSWORD|SECRET|KEY|CLIENT_ID|SMTP_HOST/.test(key)) {
          expect(changed.get(key)).toBe(value)
        }
      }
      expect(statSync(env).mode & 0o777).toBe(0o600)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
