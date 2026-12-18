import type { Client } from 'pg'

const getPostgresErrorCode = (error: unknown): string | undefined => {
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return undefined
  }
  return String(error.code)
}

const assertMutationRejected = async (
  client: Client,
  statement: string,
  values: readonly unknown[],
): Promise<void> => {
  try {
    await client.query({ text: statement, values: [...values] })
  } catch (error) {
    if (getPostgresErrorCode(error) === '55000') {
      return
    }
    throw error
  }

  throw new Error(`Immutable tenant record accepted: ${statement}`)
}

export const verifyImmutableActorAndAudit = async (
  client: Client,
  actorId: string,
  auditEventId: string,
): Promise<void> => {
  await assertMutationRejected(
    client,
    'update tenant_actors set logto_subject = $2 where id = $1',
    [actorId, 'identity_rewrite_was_accepted'],
  )
  await assertMutationRejected(
    client,
    'delete from tenant_actors where id = $1',
    [actorId],
  )
  await assertMutationRejected(
    client,
    'update audit_events set action = $2 where id = $1',
    [auditEventId, 'audit.invalid-rewrite'],
  )
  await assertMutationRejected(
    client,
    'delete from audit_events where id = $1',
    [auditEventId],
  )
}
