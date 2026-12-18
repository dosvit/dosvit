export const localLogtoAccountCenterOrigins = (
  environment: Readonly<Record<string, string | undefined>>,
): readonly string[] => [
  environment.DOSVIT_PUBLIC_PUBLIC_ORIGIN ?? 'http://localhost:3000',
  environment.DOSVIT_ADMIN_PUBLIC_ORIGIN ?? 'http://localhost:3001',
]
