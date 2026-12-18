export function localStorageEnvironment(
  environment: Readonly<Record<string, string | undefined>>,
): Readonly<Record<string, string | undefined>> {
  return {
    ...environment,
    DOSVIT_S3_ENDPOINT:
      environment.DOSVIT_S3_ENDPOINT ?? 'http://127.0.0.1:7070',
    DOSVIT_S3_ACCESS_KEY:
      environment.DOSVIT_S3_ACCESS_KEY ?? 'dosvit-local-access-key',
    DOSVIT_S3_SECRET_KEY:
      environment.DOSVIT_S3_SECRET_KEY ??
      'dosvit-local-secret-key-not-for-production',
    DOSVIT_S3_REGION: environment.DOSVIT_S3_REGION ?? 'us-east-1',
    DOSVIT_S3_BUCKET: environment.DOSVIT_S3_BUCKET ?? 'dosvit-local-images',
    DOSVIT_IMAGOR_PUBLIC_URL:
      environment.DOSVIT_IMAGOR_PUBLIC_URL ?? 'http://127.0.0.1:8000',
    DOSVIT_IMAGOR_UNSAFE: environment.DOSVIT_IMAGOR_UNSAFE ?? 'true',
  }
}
