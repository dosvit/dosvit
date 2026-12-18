# Geocoding product boundary and live relevance gate

## Implemented boundary

The shared address suggestion boundary is implemented without making Photon a
browser dependency:

- `@dosvit/contracts/geocoding` defines schema-first oRPC `search` and optional
  `reverse` procedures;
- the browser can provide only a bounded query/limit or a coordinate pair;
- the API derives the municipality scope and center from the selected tenant
  and municipality profile;
- the API adapter fixes Ukrainian output and the `UA` country restriction and
  maps Photon responses to a provider-neutral address shape;
- provider outage details are not returned to the browser; both procedures
  return an explicit `unavailable` state and an explicit manual-entry path;
- Member Profile is the first real integration. Search assists both stored
  addresses, while all manual fields remain usable during an outage.

Selecting a suggestion stores its structured fields, opaque reference, and
coordinates in the existing member-address shape. Editing any address field
after selection changes the address to manual and clears the reference and
coordinates. This prevents a manually changed address from retaining stale
geocoder precision.

Search and reverse lookup are intentionally public procedures. They return
public OpenStreetMap-derived address data, do not read member data, and are
needed by both anonymous and authenticated product forms. Tenant resolution
still occurs before the procedure runs. Client-selected municipality IDs,
bias coordinates, country, language, provider URL, and provider options are
rejected by the strict contract.

## Server limits and configuration

The server defaults are:

| Control | Default | Accepted range |
|---|---:|---:|
| Search query | 2–200 characters | fixed by contract |
| Returned suggestions | 5 | 1–8 |
| Photon timeout | 2,000 ms | 100–30,000 ms |
| Photon concurrency per API process | 8 | 1–64 |
| Search plus reverse requests per municipality and API process | 120 per 60 seconds | 1–10,000 |
| Photon response body | 1,000,000 characters | fixed by adapter |

Photon is opt-in. With no Photon settings, the API starts normally and the UI
uses manual entry. Configuration is read only by `apps/api`; none of these
values belongs in Nuxt public runtime configuration:

- `DOSVIT_PHOTON_URL` — absolute internal HTTP(S) base URL;
- `DOSVIT_PHOTON_TIMEOUT_MS`;
- `DOSVIT_PHOTON_MAX_CONCURRENT_REQUESTS`;
- `DOSVIT_GEOCODING_REQUESTS_PER_MINUTE`.

Setting any optional limit without `DOSVIT_PHOTON_URL` is a startup
configuration error. The per-municipality rate budget is shared by search and
reverse lookup. The Photon client separately rejects excess concurrent work
instead of building an unbounded queue.

Both controls are deliberately local to one API process. The rate limiter is a
fixed in-memory window, resets on process restart, and is not a fleet-wide
quota when Kubernetes runs more than one API replica. The current guarantee is
therefore isolation between municipality scopes inside each process, including
a shared search/reverse budget and reset at the 60-second boundary. A global
municipality quota would require a shared limiter or an ingress policy and is
not part of this implementation.

## Reproducible local provider

The opt-in `geocoding` Compose profile packages the official Photon `1.2.1`
release JAR with its published SHA-256 and imports a dated, MD5-verified
Ukraine-only 1.x JSON dump. `bun run geocoding:up` performs the one-shot import
on a fresh dedicated volume and then starts Photon on loopback. Repeated starts
reuse the marked index; a mismatched dataset or unmarked database fails closed
instead of invoking Photon's destructive import over unknown data.

`bun run geocoding:test:corpus` verifies the checked-in corpus and matching
rules without a provider. `bun run geocoding:test:integration` then runs that
corpus against the actual local process. It verifies Photon status and version,
checks that any explicitly configured dataset ID matches the corpus target,
makes bounded Ukrainian forward and reverse calls, rejects malformed responses
or any result outside country code `UA`, and fails when a required case misses
its reviewed rank. Dataset identity itself is enforced by the Compose bootstrap
marker, not inferred from Photon's HTTP response. Together these checks prove
packaging, index loading, the raw provider boundary, and a small regression
sample. They do not replace the relevance review below.

### Checked-in verification corpus

The corpus uses public places and synthetic input only; it contains no migrated
or personal address data. Assertions use municipality, region, street, and
building tokens plus an acceptable rank. They intentionally do not pin OSM
identifiers, complete labels, coordinates, or latency.

| Case | Scenario | Class | Reviewed result for the pinned extract |
|---|---|---|---|
| Kyiv | locality search | required | locality at rank 1 |
| Lviv, Rynok Square 1 | urban building | required | address at rank 1 |
| Odesa, Derybasivska 1 | urban building | required | address at rank 1 |
| Kryvorivnia, Ivano-Frankivsk region | village/locality | required | locality at rank 1 |
| Kharkiv, Hryhoriia Skovorody 1 | current renamed-street address | required | observed rank 2; ranks 1–4 accepted |
| Lviv center | reverse lookup | required | locality at rank 1 |
| Kharkiv, legacy Pushkinska 1 | retained-name alias | diagnostic | no acceptable Kharkiv address observed |
| Impossible fictional address | no result | diagnostic | zero features observed |

The Kharkiv pair is intentional: the city renamed Pushkinska Street to
Hryhoriia Skovorody Street in January 2024, as recorded by the
[Kharkiv City Council](https://city.kharkiv.ua/en/news/misto/u-kharkovi-pereymenuvali-65-toponimiv-).
The pinned dataset resolves the current name, but the retained legacy query
currently yields an unrelated result outside Kharkiv. That case is diagnostic:
the verifier reports its acceptable match rank as `null` rather than claiming
legacy-alias support or making an unrelated Ukrainian result count as success.

Diagnostic cases do not fail merely because Photon found no acceptable match;
malformed or non-Ukrainian output still fails. They make known limitations
visible while manual entry remains the product fallback. A version or dataset
change must update the explicit corpus target and rerun review instead of
silently inheriting these observations.

The pins come from Photon's
[official 1.2.1 release](https://github.com/komoot/photon/releases/tag/1.2.1),
[official import/serve documentation](https://github.com/komoot/photon/blob/master/docs/usage.md),
and the maintained
[Ukraine download feed](https://download1.graphhopper.com/public/europe/ukraine/index.html).

## External acceptance gate

Unit tests prove schema bounds, Ukrainian input handling, server-derived tenant
bias, per-process municipality rate isolation, a shared search/reverse budget,
window reset, concurrency rejection, timeout mapping, provider-neutral output,
and manual fallback after timeout, rate exhaustion, or missing configuration.
They cannot prove relevance of a particular OpenStreetMap extract or Photon
index.

Before enabling Photon in a production cohort, Product and Operations must run
a production-equivalent self-hosted instance with the intended Ukraine extract
and record a privacy-safe fixture matrix. The matrix must cover at least three
municipalities from different regions and include:

1. urban street and building searches;
2. village/settlement searches where the locality is more important than a
   similarly named city street;
3. a renamed street queried by both current and retained legacy names;
4. Ukrainian and common multilingual/transliterated input;
5. incomplete search-as-you-type prefixes;
6. reverse lookup for a known municipal location;
7. no-result, timeout, restart, and concurrency-saturation behavior.

For each fixture, reviewers record the query, municipality center, expected
locality/street/building tokens, acceptable result rank, actual top results,
latency, extract timestamp, and pass/fail decision. Exact-address fixtures
must appear within the reviewed acceptable rank; locality-only fixtures must
not be displaced by a materially wrong region. Every timeout or unavailable
case must leave manual entry usable.

The checked-in corpus is deliberately smaller than this gate: it does not
claim multilingual/transliterated input, prefix relevance, retained-name alias
coverage, production latency, or behavior under a multi-replica load. Those
remain cohort-specific observations. A failed legacy-name case needs an
explicit product decision, such as accepting manual entry or adding a reviewed
alias layer; Photon alone is not assumed to solve it.

This is an **external gate** for enabling geocoding, not a blocker for profile
editing, data migration, or other forms: those continue to use manual address
entry. A changed extract, Photon version, analyzer configuration, or bias
policy reruns the matrix before rollout.
