import { Buffer } from 'node:buffer'
import { spawn } from 'node:child_process'

export type MunicipalityFeatureImportProcessInput = {
  readonly executable: string
  readonly scriptPath: string
  readonly cwd: string
  readonly environment: Readonly<Record<string, string>>
  readonly maximumOutputBytes: number
  readonly timeoutMs: number
  readonly signal?: AbortSignal | undefined
  readonly noEnvFile?: boolean
}

export type MunicipalityFeatureImportProcessResult = {
  readonly exitCode: number
  readonly stdout: string
  readonly stderr: string
}

export type MunicipalityFeatureImportProcess = (
  input: MunicipalityFeatureImportProcessInput,
) => Promise<MunicipalityFeatureImportProcessResult>

/** Runs an exact executable/argument vector. No command string reaches a shell. */
export const runMunicipalityFeatureImportProcess: MunicipalityFeatureImportProcess =
  (input) =>
    new Promise((resolve, reject) => {
      if (input.signal?.aborted) {
        reject(new Error('Municipality feature importer was cancelled'))
        return
      }
      const args = input.noEnvFile
        ? ['--no-env-file', input.scriptPath]
        : [input.scriptPath]
      const child = spawn(input.executable, args, {
        cwd: input.cwd,
        detached: process.platform !== 'win32',
        env: { ...input.environment },
        shell: false,
        stdio: ['ignore', 'pipe', 'pipe'],
      })
      const stdout: Buffer[] = []
      const stderr: Buffer[] = []
      let outputBytes = 0
      let settled = false
      let timer: ReturnType<typeof setTimeout> | undefined
      let killFallback: ReturnType<typeof setTimeout> | undefined
      let terminationError: Error | undefined

      const cleanup = (): void => {
        if (timer) clearTimeout(timer)
        if (killFallback) clearTimeout(killFallback)
        input.signal?.removeEventListener('abort', cancel)
      }

      const killProcessTree = (): void => {
        if (process.platform !== 'win32' && child.pid !== undefined) {
          try {
            process.kill(-child.pid, 'SIGKILL')
            return
          } catch {
            // Fall through when the process group has already exited.
          }
        }
        child.kill('SIGKILL')
      }

      const terminate = (error: Error): void => {
        if (settled || terminationError) return
        terminationError = error
        if (timer) clearTimeout(timer)
        input.signal?.removeEventListener('abort', cancel)
        killProcessTree()
        // `close` confirms all stdio handles and the process-group leader are
        // gone before the caller may release the municipality attempt lease.
        killFallback = setTimeout(() => {
          if (settled) return
          killProcessTree()
          settled = true
          cleanup()
          reject(
            new Error(
              'Municipality feature importer termination was not confirmed',
              {
                cause: error,
              },
            ),
          )
        }, 5_000)
        killFallback.unref()
      }

      const cancel = (): void =>
        terminate(new Error('Municipality feature importer was cancelled'))

      const collect = (target: Buffer[], chunk: Buffer): void => {
        if (settled) return
        outputBytes += chunk.byteLength
        if (outputBytes > input.maximumOutputBytes) {
          terminate(
            new Error(
              'Municipality feature importer output exceeded its bound',
            ),
          )
          return
        }
        target.push(chunk)
      }

      child.stdout.on('data', (chunk: Buffer) => collect(stdout, chunk))
      child.stderr.on('data', (chunk: Buffer) => collect(stderr, chunk))
      child.once('error', () => {
        if (settled) return
        settled = true
        cleanup()
        reject(new Error('Municipality feature importer could not be started'))
      })
      child.once('close', (code) => {
        if (settled) return
        settled = true
        cleanup()
        if (terminationError) {
          reject(terminationError)
          return
        }
        resolve({
          exitCode: code ?? -1,
          stdout: Buffer.concat(stdout).toString('utf8'),
          stderr: Buffer.concat(stderr).toString('utf8'),
        })
      })
      timer = setTimeout(
        () =>
          terminate(
            new Error('Municipality feature importer exceeded its timeout'),
          ),
        input.timeoutMs,
      )
      input.signal?.addEventListener('abort', cancel, { once: true })
    })
