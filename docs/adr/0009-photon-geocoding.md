# ADR 0009: Self-hosted Photon geocoding

- Status: Accepted
- Date: 2026-07-30

## Context

Editors need Ukrainian address autocomplete and optional reverse lookup.
Pelias is operationally excessive for the known need; the public Nominatim
service does not permit autocomplete.

## Decision

Self-host Photon from a Ukraine-focused OpenStreetMap extract behind a narrow
DOSVIT adapter. Requests use municipality/region bias and Ukrainian output
where available. The UI always permits manual entry. PostgreSQL stores selected
address text and coordinates, not a provider response as authoritative data.

## Consequences

- Photon can be tuned or replaced without changing feature contracts.
- Extract refresh and relevance monitoring are operational responsibilities.
- Geocoder failure does not block manual data entry.

## Required proof

Representative urban, village, renamed-street, building, and multilingual
queries across several municipalities must pass relevance and timeout tests.
The implemented unit boundary and the still-external live acceptance matrix are
tracked in
[`docs/operators/geocoding-operations.md`](../operators/geocoding-operations.md).
