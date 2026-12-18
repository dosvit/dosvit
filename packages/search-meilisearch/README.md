# `@dosvit/search-meilisearch`

Server-only Meilisearch adapter for disposable feature search projections.
PostgreSQL stays authoritative.

The package:

- derives every live index name from a registered feature key and schema version;
- requires stable municipality-scoped projection IDs;
- keeps municipality, feature, locale, visibility, and publication filters under
  server control;
- uses Meilisearch federated multi-search to merge enabled feature indexes into
  one relevance-ranked, page-based public result without a gateway-owned index;
- waits for asynchronous write tasks and turns task failures into retryable
  errors;
- configures a newly created live index before the first incremental document
  write;
- bounds projection text to 100,000 UTF-16 code units without splitting a
  surrogate pair;
- builds full replacements in a shadow index and publishes them with an atomic
  index swap;
- returns an explicit unavailable result for public search outages instead of
  breaking ordinary feature reads.

Feature jobs must query the current PostgreSQL record when handling an event.
They must not project an event payload directly: re-reading the authoritative
row makes out-of-order update and delete events converge on current state.

Federated request and pagination semantics follow the official
[Meilisearch federated search documentation](https://www.meilisearch.com/docs/capabilities/multi_search/getting_started/federated_search).
