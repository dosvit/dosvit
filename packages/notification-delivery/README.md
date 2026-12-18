# Notification delivery

Server-only delivery primitives for feature-owned transactional email.

Features decide when a message exists, own its typed Ukrainian template, and
enqueue an immutable request in the municipality database. This package owns
only idempotency, bounded leases and attempts, suppression, rendering
validation, and SMTP/test transport. It is not a template editor or workflow
engine.

Inngest events contain only the municipality UUID, request UUID, and an
idempotency key. Recipient addresses, template payloads, and rendered content
remain in the municipality database and SMTP process boundary and must not be
written to operational logs.
