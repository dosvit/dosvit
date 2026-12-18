# `@dosvit/job-events`

Shared runtime-validated contracts for events crossing the API/worker
boundary. Producers use the builders so the event ID and municipality context
are consistent; workers reuse the same Zod schemas in their Inngest triggers.
Every producer ID contains both the municipality UUID and producer idempotency
key, so equal local keys in different municipality databases cannot collide.
Static Pages and News use separate record-projection and full-rebuild events;
content and recipient data never cross this queue boundary.
