# GeoCSV hosting

The read-only Cloudflare Worker serves GeoCSV snapshots from private R2.
`mermaid-publisher` owns snapshot creation, exhaustive scientific validation,
gating, upload, latest activation and archive recording. Follow its
[contract](../../mermaid-publisher/docs/geocsv/contract.md) and
[workflow](../../mermaid-publisher/docs/geocsv/workflow.md).
The [payload schema](../../mermaid-geocsv/docs/format-spec.md) and scientific
APIs belong to the consumer. Hosting never interprets or rewrites scientific data.

For crossing rows, `derived_time` is the epoch of the position anchor used by
Automaid. When the close-fix fallback applies, it equals the retained GPS fix
time and can differ from the pressure-interpolated threshold-crossing time.
See the [producer’s scientific source rules](../../automaid/docs/geocsv.md#scientific-source-rules).

## Current service

The `.csv` publication contract was deployed and verified on 2026-12-23 using
Worker revision `686f83dfb897d49a2cbfde8dd94e19a29ed4f4fd`. The current testing
snapshot is `2026-12-23T04:37:49.804000Z`, using schema `1.0.0-rc3` and 103
instrument CSV files. Its publication and scientific evidence are recorded in
the [publisher evidence index](../../mermaid-publisher/docs/geocsv/evidence.md).

| Public service identifier | Value |
| --- | --- |
| Worker | `bathymetrix-geocsv` |
| Route | `bathymetrix.com/geocsv/*` |
| R2 binding | `GEOCSV` |
| Testing collection | `https://bathymetrix.com/geocsv/testing/` |
| Testing key prefix | `geocsv/testing` |
| Production pointer | `/geocsv/latest.json` (inactive) |

The static overview at `/geocsv/` and unrelated pages retain GitHub Pages as
origin. Testing and production have separate pointers, object namespaces and
flag requirements. Testing successes carry `X-MERMAID-Testing: true`.

All hosted data are testing only. Production scope and licensing remain unresolved. Cite MH network DOI
`10.7914/SN/MH`. Software licensing does not establish a data license.
Scientific acceptance, an available service and testing publication do not
authorize uploads, production activation or a formal release. Further uploads,
deployment and retirement require explicit authorization. Retain exact bytes
until authorized retirement; never reuse a retired identity for different bytes.
Testing pinned links do not promise indefinite availability; production retention
is indefinite. [Evidence records](../../mermaid-publisher/docs/geocsv/evidence.md)
remain bound to their original inputs and software.

## Routes and bytes

The Worker accepts only GET/HEAD. The publication contract provides isolated
collection-relative `latest.json`, temporary 302 redirects at `latest`, `latest/`
and `latest/<instrument>.csv`, and
`releases/<component>/{manifest.json,validation.json,<instrument>.csv}`.
The `.csv` contract was deployed and publicly verified before publication on
2026-12-23. Superseded testing payload filenames are
outside the current contract. Their inventories are omitted from testing
archive listings until separately authorized retirement.
Deployed bundle support adds the exact `MERMAID.geocsv.tar.gz` filename, served
as `application/gzip` with an attachment filename and no HTTP content encoding.
Its stored gzip bytes retain the immutable/no-transform policy.
Latest and redirect responses bypass caches. Successful immutable objects use
`public, max-age=31536000, immutable, no-transform`; misses and errors are not
cached. `Cache-Control: no-cache` or `no-store` forces a storage read for
verification. HEAD returns object metadata without a body. Payloads are stored
uncompressed, streamed without transformation and served with exact byte counts.
The browser URL `https://bathymetrix.com/geocsv/testing/latest/` redirects to
the currently selected release directory. The redirect follows the isolated
latest pointer on every request; an absent pointer returns 404.
Deployed and verified on 2026-11-04: GET/HEAD returned an uncached 302 to the
selected testing directory, and following the redirect returned 200 with
instrument files and the bundle. Production `latest/` remained 404.
The slashless `latest` alias was deployed and verified on 2026-12-23. Both
spellings redirect directly to the selected release directory
with `Cache-Control: no-store, max-age=0`.

Only the two creation-timestamp time-separator colons become hyphens in paths.
JSON release identities retain the original spelling and fractional digits.
Literal-colon and percent-encoded release components are rejected before cache
lookup. There are no upload/admin routes or schema-dependent rewrites.

### Browser archive listings

Listing routes implemented in this checkout are `/geocsv/testing/`, `/geocsv/testing/index.html`,
`/geocsv/testing/releases/` and the separate production `/geocsv/releases/`.
They use paginated read-only R2 listing and manifests; directories without a
manifest are omitted. Identity/path/collection flags must agree or return an
uncached 503. Deployed pages use a plain clickable directory tree,
with exact release components and a latest marker. Each
`releases/<component>/` URL opens its own file tree, independent of latest.
Instrument links come from the manifest; validation and bundle links appear
only when the corresponding objects exist. Missing release manifests and
superseded testing inventories return 404 from their directory pages.
Listings do not parse payload schemas or establish acceptance. They use no browser
JavaScript and respond `no-store`. The static preview cannot generate these
Worker-owned pages.

The deployed Worker discovers report, validation and bundle links through each release's
paginated R2 listing, without individual object HEAD requests. Instrument links
remain manifest-defined. This reduces storage round trips for full-corpus pages;
the optimization was deployed with the `.csv` contract on 2026-12-23.

Directory-tree, per-release page, bundle and auxiliary-report routes were
deployed on 2026-11-03. Existing hosted snapshots have no automatic bundle or
report backfill. Further deployments and uploads require explicit authorization. The publisher
builds and records bundles; this Worker serves existing objects only.

## Deployment and access constraints

Use `workers/geocsv/wrangler.example.jsonc` as a portable template. Actual
configuration, approved bucket/account settings, SDK credentials and DNS records
remain in private locations outside checkouts. Resolve an external configuration's
entry point relative to that file or use an absolute path. Keep public bucket
URLs disabled and the Worker binding read-only. The SDK provider owns credentials.
Do not print them or store them in repository files, including ignored files.

Cloudflare is authoritative, DNSSEC is enabled, website TLS uses Full (strict),
and GitHub Pages remains origin. Only the approved website hostnames are proxied;
mail/service records retain their intended routing. The GeoCSV route requires
proxied DNS. Python GET/HEAD clients require the scoped Browser Integrity Check
exception for the collection; do not disable unrelated security controls.
No zone-wide cache rule should override exact-byte, no-store or uncached-error
behavior. Actual DNS inventories and account settings remain private.

Before an authorized deployment, run Worker tests and review the external
configuration, route and binding. After deployment verify static pass-through,
GET/HEAD for both `latest` and `latest/`, testing flags, pointer isolation,
immutable exact bytes and uncached
misses using ordinary Python clients. Verify schema compatibility separately
through public fetch/read APIs. A deployment does not authorize data upload.

### Deployment commands

`MERMAID_PUBLISHER_GEOCSV_CONFIG` names the private configuration directory.
The site deployment commands read `wrangler.jsonc` from that directory; the
publisher separately reads `r2.json` and `instruments.csv`. The Worker name,
route, binding and approved storage destination must be checked before deploying.
The supplied configuration remains outside this checkout. Its `main` can point
to the Worker source; the commands explicitly select this checkout's entry point.

Use a supported Node.js LTS runtime (Node >= 22) and the pinned Wrangler version:

```bash
cd workers/geocsv
npm ci
npm test
npm run deploy:plan
```

The plan compiles and checks the Worker without uploading it. After explicit
deployment authorization, run `npm run deploy`. It reruns the tests and uses
Wrangler's strict conflict check. Both commands require the directory variable
and disable automatic project reconfiguration. They do not publish snapshots
or activate a data pointer. Keep configuration-bearing deployment logs private
and outside repository files; do not paste their values into public evidence.

Worker deployment also requires an authenticated Wrangler session. When its
Cloudflare OAuth login has expired, use `wrangler login` and approve the
authorization in the browser before retrying deployment. Routine snapshot
uploads use the publisher's separately configured R2 SDK credentials.

### Recovery

Inspect live state before retries or activation recovery. A Worker fault can be
isolated by removing its route or reverting website proxying while preserving
GitHub Pages; either is an explicitly authorized infrastructure operation.
DNS-provider rollback requires compatible DNSSEC/DS state and verification of
website, redirects and mail after resolver caches expire. Do not restore an
incompatible DS record. Data rollback changes only a separately authorized latest
pointer after verification; immutable snapshots are never rewritten.

### Origin TLS recovery (2026-12-23)

Cloudflare returned HTTP 526 for the static apex and `www` website because
the GitHub Pages origin certificate had expired on 2026-12-21 at 03:30 UTC.
Direct TLS verification failed for both hostnames across all four GitHub Pages
IPv4 origins. GitHub Pages showed a certificate request error. The GeoCSV
testing Worker continued operating through Cloudflare.

Recovery temporarily set the website DNS records to DNS-only, verified domain
ownership in GitHub, and removed and re-added the Pages custom domain to
restart certificate provisioning. The new certificate covered both hostnames
and was valid through 2027-03-23. DNS-only routing temporarily bypassed the
GeoCSV Worker. After direct origin TLS checks passed, website
proxying was restored and HTTPS enforcement was enabled in GitHub Pages.
Cloudflare remained in Full (strict) mode and DNSSEC remained enabled.
The specific cause of the original certificate request failure was not
established independently of the combined recovery steps.

Post-recovery checks through Cloudflare verified the rc3 static landing page
at both HTTPS hostnames, testing listings and latest redirects, the testing
pointer for `2026-12-22T16:35:42.347000Z`, a manifest-pinned GeoCSV download
against its SHA-256 and size, the immutable bundle response, and HTTP 404
for all production latest endpoints. The recovery required no Worker
deployment or changes to hosted data. GitHub Pages certificate renewal remains
an operational dependency while it serves as the proxied website origin.

## Hosting TODOs

- [ ] Migrate the static website from GitHub Pages to Cloudflare Pages,
  retaining GitHub as the source repository. Eliminate the GitHub Pages origin
  certificate dependency while preserving public URLs, the GeoCSV Worker,
  R2 snapshots, DNSSEC and mail/service routing. Verify both HTTPS hostnames
  and the GeoCSV service before retiring the old origin.
- [ ] Add independent, scheduled website health checks with Healthchecks.io
  dead-man monitoring. Verify HTTPS availability and expected page content at
  the apex and `www` hostnames, including the GeoCSV landing page. Monitor
  certificate validity and approaching expiration, including the GitHub Pages
  origin certificate while that origin remains in service.
- [ ] Add a separate end-to-end GeoCSV host-to-consumer health check with
  Healthchecks.io. Resolve the active testing snapshot through the public
  latest pointer, verify the manifest and a representative immutable download
  against its declared size and SHA-256, and fetch and parse the payload using
  the supported consumer API. Check that production latest remains inactive
  during the testing-only phase. Keep the check read-only and independent of
  publication jobs.

Run the checks from outside the monitored hosting infrastructure and send
success heartbeats only after their respective checks pass. Configure alerts
for failed checks and missed heartbeats, including scheduler or host failure.
Keep Healthchecks.io ping URLs and operational configuration outside the
repository, as with other private infrastructure configuration. All items
above are planned work.

## Verification

From the repository root:

```bash
cd workers/geocsv
node --test test/*.test.js
```

Tests cover streaming, identity encoding, exact bytes, caching, collection
isolation, flags, pointer/manifest consistency, redirects, listings, HEAD and
write rejection. Scientific/publication tests belong to the publisher.
For read-only live checks, request testing latest, fetch its manifest-pinned
payloads, verify hashes and parse with the current consumer. Check production
latest separately. Do not infer deployed behavior from local source alone.

Primary references: [Worker routes](https://developers.cloudflare.com/workers/configuration/routing/routes/),
[Full strict TLS](https://developers.cloudflare.com/ssl/origin-configuration/ssl-modes/full-strict/),
[R2 Worker API](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/) and
[conditional S3 writes](https://developers.cloudflare.com/r2/api/s3/extensions/).

## Mapping and snapshot-diff routes

The deployed Worker supports {instrument}.mapping.csv, {instrument}.diff, and
comparison.json at immutable release paths with GET/HEAD, exact bytes and the
existing cache policy. Diffs use text/plain; mappings use text/csv. Release pages
link available reports. The publisher owns their generation, checksums and
activation policy; see its publication-reports.md contract. A Metadata Changes
website page is outside this implementation scope.

## Payload

Automaid declares `schema: MERMAID GeoCSV v1.0.0-rc3`. Consumer 0.31.0
reads the payload and publisher 0.10.0 validates it before activation. The
Worker suite verifies exact rc3 payload bytes and testing-collection isolation.
