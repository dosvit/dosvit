import type { ObjectStorageConfig } from './config'
import { StorageError } from './storage-error'

export const assertLocalStorageEndpoint = (endpoint: string): void => {
  const hostname = new URL(endpoint).hostname
  if (!['localhost', '127.0.0.1', '[::1]'].includes(hostname)) {
    throw new StorageError(
      'CONFIGURATION_INVALID',
      'Local storage operation accepts only a loopback S3 endpoint.',
    )
  }
}

export const assertBucketName = (bucket: string): void => {
  if (
    bucket.length < 3 ||
    bucket.length > 63 ||
    !/^[a-z0-9][a-z0-9.-]*[a-z0-9]$/u.test(bucket)
  ) {
    throw new StorageError(
      'CONFIGURATION_INVALID',
      'Local storage bucket must use a valid DNS-style S3 name.',
    )
  }
}

const escapeCurlConfigValue = (value: string): string =>
  value
    .replace(/\\/gu, '\\\\')
    .replace(/"/gu, '\\"')
    .replace(/\r/gu, '\\r')
    .replace(/\n/gu, '\\n')

export const requestLocalBucket = async (
  method: 'DELETE' | 'HEAD' | 'PUT',
  bucket: string,
  config: ObjectStorageConfig,
): Promise<number> => {
  assertLocalStorageEndpoint(config.endpoint)
  assertBucketName(bucket)
  const subprocess = Bun.spawn(
    [
      'curl',
      '--config',
      '-',
      '--silent',
      '--show-error',
      '--output',
      '/dev/null',
      '--write-out',
      '%{http_code}',
      ...(method === 'HEAD' ? ['--head'] : ['--request', method]),
      `${config.endpoint}/${bucket}`,
    ],
    {
      stdin: 'pipe',
      stdout: 'pipe',
      stderr: 'pipe',
    },
  )
  subprocess.stdin.write(
    [
      `aws-sigv4 = "aws:amz:${escapeCurlConfigValue(config.region)}:s3"`,
      `user = "${escapeCurlConfigValue(`${config.accessKeyId}:${config.secretAccessKey}`)}"`,
      '',
    ].join('\n'),
  )
  subprocess.stdin.end()

  const [exitCode, stdout, stderr] = await Promise.all([
    subprocess.exited,
    new Response(subprocess.stdout).text(),
    new Response(subprocess.stderr).text(),
  ])
  if (exitCode !== 0) {
    throw new StorageError(
      'OBJECT_STORE_REQUEST_FAILED',
      `Local bucket request failed: ${stderr.trim() || `curl exit ${exitCode}`}`,
    )
  }

  const status = Number(stdout.trim())
  if (!Number.isInteger(status)) {
    throw new StorageError(
      'OBJECT_STORE_REQUEST_FAILED',
      'Local bucket request returned an invalid HTTP status.',
    )
  }
  return status
}
