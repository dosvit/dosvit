import { describe, expect, it } from 'vitest'

import { readNotificationWorkerConfig } from './notification-worker-config'

describe('notification worker configuration', () => {
  it('defaults to bounded local capture and HTTPS public URLs', () => {
    expect(readNotificationWorkerConfig({})).toEqual({
      transport: 'capture',
      messageIdDomain: 'notifications.dosvit.local',
      publicScheme: 'https',
      publicPort: null,
    })
  })

  it('refuses capture outside local/test deployments', () => {
    expect(() =>
      readNotificationWorkerConfig({
        DOSVIT_DEPLOYMENT_ENVIRONMENT: 'production',
        DOSVIT_NOTIFICATION_TRANSPORT: 'capture',
      }),
    ).toThrow(/local\/test only/u)
    expect(
      readNotificationWorkerConfig({
        DOSVIT_DEPLOYMENT_ENVIRONMENT: 'production',
        DOSVIT_NOTIFICATION_TRANSPORT: 'smtp',
      }).transport,
    ).toBe('smtp')
  })
})
