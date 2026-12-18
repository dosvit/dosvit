# ADR 0006: S3-compatible objects and Imagor

- Status: Accepted
- Date: 2026-07-30

## Context

Many retained features own documents, galleries, and images. Binary content
does not belong in PostgreSQL and feature code should not depend on a single
cloud vendor.

## Decision

Store originals in S3-compatible storage, using Versity in local Compose.
PostgreSQL stores stable object metadata; features own attachment relations.
Keys include the stable municipality ID. Authorized server flows issue upload
and download access. Imagor serves signed transformations without overwriting
originals.

## Consequences

- Storage implementations can change behind the S3 protocol.
- Object authorization and metadata remain application concerns.
- File migration and reconciliation must include size and checksums.

## Required proof

Cross-municipality denial, multipart upload, malware/content policy, signed
delivery, image transformation, delete/retention, backup, and file migration
must be tested.
