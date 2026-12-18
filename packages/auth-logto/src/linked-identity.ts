import { createHmac, timingSafeEqual } from 'node:crypto'

import { createManagementApi } from '@logto/api/management'

import { LOGTO_OSS_MANAGEMENT_API_INDICATOR } from './config'
import {
  LogtoManagementApiError,
  type RemoteLogtoManagementOptions,
} from './management-api'

export type LogtoLinkedIdentityPort = {
  readLinkedSubject(
    userId: string,
    connectorTarget: string,
  ): Promise<string | null>
}

export type LinkedIdentityExpectation = {
  readonly userId: string
  readonly providerKey: string
  readonly connectorTarget: string
  readonly expectedSubjectFingerprint: string
}

export type LinkedIdentityEvidence = {
  readonly userId: string
  readonly providerKey: string
  readonly connectorTarget: string
  readonly subjectFingerprint: string
}

const fingerprintPrefix = 'hmac-sha256:'

/**
 * Creates a stable migration-safe reference without storing a BankID, tax,
 * Facebook, or other provider identifier in manifests, reports, or logs.
 */
export const fingerprintExternalIdentitySubject = (
  providerKey: string,
  subject: string,
  hmacKey: string,
): string => {
  if (!providerKey.trim() || !subject || hmacKey.length < 32) {
    throw new Error(
      'External identity fingerprints require a provider, subject, and a 32-character migration HMAC key.',
    )
  }

  const digest = createHmac('sha256', hmacKey)
    .update(providerKey)
    .update('\u001f')
    .update(subject)
    .digest('hex')
  return `${fingerprintPrefix}${digest}`
}

const sameFingerprint = (actual: string, expected: string): boolean => {
  if (
    !actual.startsWith(fingerprintPrefix) ||
    !expected.startsWith(fingerprintPrefix)
  ) {
    return false
  }
  const actualBuffer = Buffer.from(actual)
  const expectedBuffer = Buffer.from(expected)
  return (
    actualBuffer.length === expectedBuffer.length &&
    timingSafeEqual(actualBuffer, expectedBuffer)
  )
}

/**
 * Verifies the result of Logto's explicit Account Center linking journey.
 * It never mutates identities and never treats matching email as proof.
 */
export const verifyExplicitLinkedIdentity = async (
  port: LogtoLinkedIdentityPort,
  expectation: LinkedIdentityExpectation,
  hmacKey: string,
): Promise<LinkedIdentityEvidence> => {
  const subject = await port.readLinkedSubject(
    expectation.userId,
    expectation.connectorTarget,
  )
  if (!subject) {
    throw new Error('The expected external identity is not linked in Logto.')
  }

  const fingerprint = fingerprintExternalIdentitySubject(
    expectation.providerKey,
    subject,
    hmacKey,
  )
  if (!sameFingerprint(fingerprint, expectation.expectedSubjectFingerprint)) {
    throw new Error(
      'The linked external identity does not match the reviewed mapping.',
    )
  }

  return {
    userId: expectation.userId,
    providerKey: expectation.providerKey,
    connectorTarget: expectation.connectorTarget,
    subjectFingerprint: fingerprint,
  }
}

type ManagementApiClient = ReturnType<typeof createManagementApi>['apiClient']

const createPort = (client: ManagementApiClient): LogtoLinkedIdentityPort => ({
  async readLinkedSubject(userId, connectorTarget) {
    const result = await client.GET('/api/users/{userId}', {
      params: { path: { userId } },
    })
    if (!result.response.ok || !result.data) {
      throw new LogtoManagementApiError(
        'get user linked identities',
        result.response.status,
      )
    }

    return result.data.identities[connectorTarget]?.userId ?? null
  },
})

export const createRemoteLogtoLinkedIdentityPort = ({
  apiIndicator,
  clientId,
  clientSecret,
  endpoint,
}: RemoteLogtoManagementOptions): LogtoLinkedIdentityPort => {
  const { apiClient } = createManagementApi('default', {
    clientId,
    clientSecret,
    baseUrl: endpoint.replace(/\/+$/u, ''),
    apiIndicator: apiIndicator ?? LOGTO_OSS_MANAGEMENT_API_INDICATOR,
  })

  return createPort(apiClient)
}
