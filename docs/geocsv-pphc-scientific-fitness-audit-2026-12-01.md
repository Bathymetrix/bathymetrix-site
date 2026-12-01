# PPHC audit of GeoCSV hosting and scientific use

**2026-12-01 · bathymetrix-site revision `16a8e343852c309b2f84dafd1c1337c5146dbc73`**

The public testing service delivered **all 103 individually manifested files** at the sizes and hashes in the pinned manifest. The independently downloaded bundle contained exactly the same files. The production latest pointer returned HTTP 404. The host therefore supplied reproducible access to the tested bytes at the time of this audit. Interpretation of the receiver positions and timing depends on information beyond the hosting response.

## Live contract checks

The audit used unauthenticated public GET and HEAD requests. The following observations describe the public routes on the audit date. The checkout revision identifies inspected source; these probes do not identify a deployed source revision.

| Request or artifact | Direct result |
| --- | --- |
| GET `/geocsv/testing/latest.json` | HTTP 200, `testing_only: true`, `X-MERMAID-Testing: true`, `no-store, max-age=0`. Literal release ID `2026-11-20T19:43:25.083000Z`. |
| HEAD `/geocsv/testing/latest` and `/geocsv/testing/latest/` | Both returned HTTP 302 to `/geocsv/testing/releases/2026-11-20T19-43-25.083000Z/`. Following the directory redirect returned HTTP 200. |
| HEAD `/geocsv/testing/latest/P0019.geocsv` | HTTP 302 to the same release's pinned P0019 file. |
| GET pinned manifest | Matching ID and testing flag. SHA-256 `f7dc4b46c4634e734189bd12d3c68f78f73fbec23dbaa52b0ba711453b9ff3b3`. |
| Public consumer fetch of all pinned files | 103 individual files totaling 348,344,327 bytes. Each verified against the same exact manifest. A separate in-memory fetch and read of P0006 returned 20,345 rows. |
| GET pinned bundle | SHA-256 `b8c6f05aeba44fa5859d16d9b0eed20e7f7066e9ec96caa01116f737bbd9b854`. Checked the complete member-name list, each size and every member SHA-256. |
| GET pinned validation and comparison | Validation SHA-256 `d55a7fd405bb7dd2eb77bed50caa23f9a6a724b7e88be59bc0c7da0c95245d46`. Comparison SHA-256 `8e6247182415003c4b6d3555b2940e592bafa93d1354d004baee0831c5ea81df`. Both match recorded archive evidence. |
| GET `/geocsv/latest.json` | HTTP 404. This specifically verifies the production pointer. |

The pinned manifest, bundle, validation and comparison responses observed here had the testing header, `public, max-age=31536000, immutable, no-transform`, and no HTTP content encoding when requested with identity encoding. Hashes identify the stored gzip bytes independently of member hashes. [Pinned testing directory](https://bathymetrix.com/geocsv/testing/releases/2026-11-20T19-43-25.083000Z/) · [Download and testing agreement](../../mermaid-publisher/docs/geocsv/contract.md)

**Local verification.** All 25 Worker tests passed with `node --test test/*.test.js` from `workers/geocsv/`. They exercise GET/HEAD, rejection of writes, cache behavior, exact bytes, collection flags, listings, redirects, report routes and error handling. Code inspection confirms that latest resolves a pointer; directory listings enumerate manifests; immutable reads serve stored objects. Listing membership can therefore precede activation or survive supersession. Treat the pointer and the snapshot-specific evidence as distinct records. Local tests supply the write-rejection evidence; live probes were read-only. [Worker](../workers/geocsv/src/index.js#L54) · [Listing](../workers/geocsv/src/archives.js#L17) · [Worker tests](../workers/geocsv/test/worker.test.js)

## Findings and scientific use

**Deployment documentation is stale in two verifiable places.** The runbook says full-corpus testing awaits the rebuild, and says deployment of the slashless latest alias is pending. The live payload hashes, published validation and both redirect responses establish later observable behavior. Update those status statements with a date, release ID and evidence. The public responses cannot determine which internal listing optimization is deployed. [Current-service claim](geocsv-hosting.md#current-service) · [Alias claim](geocsv-hosting.md#routes-and-bytes) · [Exhaustive validation rerun](../../mermaid-publisher/docs/geocsv/pphc-scientific-fitness-audit-2026-12-01.md)

**Testing status and scientific provenance can be lost after download.** The public page, HTTP header, manifest and fetch-result provenance identify the testing collection. None of the 103 payloads contained a `testing_only` declaration in its GeoCSV comments. The bundle contains the manifested instrument files only. A loose file or extracted member retains its creation identity and producer header but loses the explicit collection flag. This follows the verbatim-byte contract. For a shared analysis, retain the pinned manifest, selected file hash, and testing status with the derivative. A `latest` URL can resolve to a different snapshot on a later date. The network DOI identifies the network; exact release and file hashes identify the metadata used. Testing retention and licensing remain separate from public reachability. [Landing page](../geocsv/index.html#L51) · [Consumer provenance](../../mermaid-geocsv/docs/fetch.md#provenance)

**“Validated” needs a scientific scope.** The report covers original MiniSEED/SAC pairs in the included inventory. When the client assigns one anchor location to a long merged trace, the estimated positions can vary even though every individual file is intact and the merge passes association. The real P0019 example has a 364 m spread from its anchor; P0006 has only 0.11 m in the saved clipped example. The landing page's description of drifting hydrophones and station headers is accurate. When describing the validation result publicly, identify the original-pair scope and link to the interpretation of merged products. [Consumer measurements](../../mermaid-geocsv/docs/pphc-scientific-fitness-audit-2026-12-01.md) · [Producer assumptions](../../automaid/docs/pphc-scientific-fitness-audit-2026-12-01.md)

## Repeating the check

Read testing latest once, retain its literal ID, then fetch the pinned manifest, payloads and reports. Use `geocsv.fetch(base_url="https://bathymetrix.com/geocsv/testing/", release=release_id, output_dir=temporary_directory)` for individual files. Independently hash each bundle member against the manifest. Probe production latest separately. The Worker and public endpoint provide transport evidence. Approval for a scientific release requires the publisher and scientific owners' additional gates.
