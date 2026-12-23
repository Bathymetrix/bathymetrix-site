import assert from "node:assert/strict";
import test from "node:test";
import { handle, releaseKey, validRelease } from "../src/index.js";

const release = "2026-10-21T22:48:33.277000001Z";
const releasePath = release.replaceAll(":", "-");
const encoded = encodeURIComponent(release);
const prefix = `geocsv/releases/${releasePath}/`;
const payload = "# dataset: GeoCSV 2.0\n# schema: MERMAID GeoCSV v1.0.0-rc3\n"
  + "# created: 2026-10-21T22:48:33.277000Z\n# delimiter: ,\n# lineterminator: \\n\n"
  + "# field_unit: unitless,iso8601,iso8601,unitless,unitless,unitless,unitless,unitless,degrees_north,degrees_east,unitless,unitless,degrees_north,degrees_east,mbar,mbar,hertz,unitless,seconds,seconds,unitless\n"
  + "# field_type: string,datetime,datetime,string,string,string,string,string,float,float,float,float,float,float,float,float,float,integer,float,float,string\n"
  + "type,measured_time,derived_time,network,station,location,channel,data_quality,measured_latitude,measured_longitude,measured_hdop,measured_vdop,estimated_latitude,estimated_longitude,measured_pressure,estimated_pressure,sample_rate,sample_count,clock_offset,time_correction_applied,source_filename\n"
  + "waveform,,2026-10-21T00:00:00.000000Z,MH,P0006,40,MDH,Q,,,,,12,-150,10000,,2.5,4,,0,synthetic.MER\n";

function setup() {
  const data = new Map([
    ["geocsv/latest.json", JSON.stringify({ release_id: release, testing_only: false, manifest: `releases/${releasePath}/manifest.json` })],
    [prefix + "manifest.json", JSON.stringify({ release_id: release, testing_only: false, files: [{ filename: "P0006.csv" }] })],
    [prefix + "P0006.csv", payload],
  ]);
  const reads = [];
  const listings = [];
  const object = key => {
    reads.push(key);
    if (!data.has(key)) return null;
    const value = data.get(key);
    return { body: new Blob([value]).stream(), text: async () => value,
      size: Buffer.byteLength(value), httpEtag: '"test-etag"', writeHttpMetadata: () => {} };
  };
  const env = { GEOCSV: {
    get: async key => object(key), head: async key => object(key),
    list: async options => {
      listings.push(options);
      const directories = [...new Set([...data.keys()]
        .filter(key => key.startsWith(options.prefix) && key.slice(options.prefix.length).includes("/"))
        .map(key => options.prefix + key.slice(options.prefix.length).split("/")[0] + "/"))].sort();
      // One prefix per page exercises R2 cursor handling.
      const offset = Number(options.cursor || 0);
      const truncated = offset + 1 < directories.length;
      return { objects: [...data.keys()].filter(key => key.startsWith(options.prefix)
          && !key.slice(options.prefix.length).includes("/")).map(key => ({ key })),
        delimitedPrefixes: directories.slice(offset, offset + 1), truncated,
        ...(truncated ? { cursor: String(offset + 1) } : {}) };
    },
  } };
  const entries = new Map();
  const cache = {
    match: async request => entries.get(request.url)?.clone(),
    put: async (request, response) => { entries.set(request.url, response); },
  };
  const pending = [];
  const ctx = { waitUntil: promise => pending.push(promise) };
  const originFetch = async () => new Response("GitHub Pages origin");
  const request = (path, options = {}) => handle(new Request(`https://bathymetrix.com${path}`, options), env, ctx, { cache, originFetch });
  return { data, reads, listings, entries, pending, request };
}

test("timestamp validation preserves fractional spelling and calendar limits", () => {
  for (const id of [release, "test-001", "2024-02-29T00:00:00Z"]) assert.ok(validRelease(id));
  for (const id of [encoded, "2026-02-29T00:00:00Z", "0000-01-01T00:00:00Z", "2026-01-01T24:00:00Z", "2026-01-01T00:00:60Z"]) assert.equal(validRelease(id), false);
});

test("hyphenated paths map directly to R2 keys; encoded and literal colons are rejected", () => {
  assert.equal(releaseKey(`/geocsv/releases/${releasePath}/P0006.csv`), prefix + "P0006.csv");
  assert.equal(releaseKey(`/geocsv/releases/${encoded}/P0006.csv`), null);
  assert.equal(releaseKey(`/geocsv/releases/${encodeURIComponent(encoded)}/P0006.csv`), null);
  assert.equal(releaseKey(`/geocsv/releases/${release}/P0006.csv`), null);
  assert.equal(releaseKey("/geocsv/releases/%ZZ/P0006.csv"), null);
  assert.equal(releaseKey(`/geocsv/releases/${releasePath}/%2Fsecret`), null);
});

test("stream immutable payload and cache successful bytes", async () => {
  const state = setup();
  const path = `/geocsv/releases/${releasePath}/P0006.csv`;
  const response = await state.request(path, { headers: { "Accept-Encoding": "identity" } });
  assert.equal(response.status, 200);
  assert.equal(await response.text(), payload);
  assert.match(response.headers.get("Cache-Control"), /immutable.*no-transform/);
  assert.equal(response.headers.get("Content-Encoding"), null);
  await Promise.all(state.pending);
  const readCount = state.reads.length;
  assert.equal(await (await state.request(path)).text(), payload);
  assert.equal(state.reads.length, readCount);
  await state.request(path, { headers: { "Cache-Control": "no-cache" } });
  assert.equal(state.reads.length, readCount + 1);
});

test("no negative caching: publication after a 404 is immediately visible", async () => {
  const state = setup();
  const path = `/geocsv/releases/${releasePath}/N0001.csv`;
  const missing = await state.request(path);
  assert.equal(missing.status, 404);
  assert.match(missing.headers.get("Cache-Control"), /no-store/);
  assert.equal(state.entries.size, 0);
  state.data.set(prefix + "N0001.csv", "new publication");
  assert.equal(await (await state.request(path)).text(), "new publication");
});

test("latest pointer bypasses cache on every read", async () => {
  const state = setup();
  for (let i = 0; i < 2; i++) {
    const response = await state.request("/geocsv/latest.json");
    assert.match(response.headers.get("Cache-Control"), /no-store/);
    assert.equal((await response.json()).release_id, release);
  }
  assert.equal(state.entries.size, 0);
  assert.equal(state.reads.filter(key => key === "geocsv/latest.json").length, 2);
});

test("latest convenience URL is a temporary hyphenated release redirect", async () => {
  const state = setup();
  const response = await state.request("/geocsv/latest/P0006.csv");
  assert.equal(response.status, 302);
  assert.equal(response.headers.get("Location"), `https://bathymetrix.com/geocsv/releases/${releasePath}/P0006.csv`);
  assert.match(response.headers.get("Cache-Control"), /no-store/);
  assert.equal((await state.request("/geocsv/latest/N0001.csv")).status, 404);
});

test("superseded testing inventories are omitted without blocking current CSV snapshots", async () => {
  const state = setup();
  const root = "/geocsv/testing/";
  const current = "2026-12-22T16:35:42.347000Z";
  const currentPath = current.replaceAll(":", "-");
  const legacyDirectory = `${root}releases/${releasePath}/`;
  const directory = `${root}releases/${currentPath}/`;
  for (const [id, path, filename] of [[release, legacyDirectory, "P0006.geocsv"], [current, directory, "P0006.csv"]]) {
    state.data.set(path.slice(1) + "manifest.json", JSON.stringify({
      release_id: id, testing_only: true, files: [{ filename }],
    }));
    state.data.set(path.slice(1) + filename, payload);
    state.data.set(path.slice(1) + "P0006.mapping.csv", "mapping");
  }
  // A dotted instrument ID can resemble a report filename.
  const manifest = JSON.parse(state.data.get(directory.slice(1) + "manifest.json"));
  manifest.files.push({ filename: "P0007.mapping.csv" });
  state.data.set(directory.slice(1) + "manifest.json", JSON.stringify(manifest));
  state.data.set(directory.slice(1) + "P0007.mapping.csv", payload);
  state.data.set(root.slice(1) + "latest.json", JSON.stringify({
    release_id: current, testing_only: true, manifest: `releases/${currentPath}/manifest.json`,
  }));
  const redirect = await state.request(root + "latest/P0006.csv");
  assert.equal(redirect.status, 302);
  assert.equal(redirect.headers.get("Location"), `https://bathymetrix.com${directory}P0006.csv`);
  assert.match(redirect.headers.get("Cache-Control"), /no-store/);
  assert.equal((await state.request(root + "latest/P0006.geocsv")).status, 404);
  const response = await state.request(directory + "P0006.csv");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Content-Type"), "text/csv; charset=utf-8");
  assert.equal(response.headers.get("X-MERMAID-Testing"), "true");
  assert.equal(await response.text(), payload);
  const head = await state.request(directory + "P0006.csv", { method: "HEAD" });
  assert.equal(head.status, 200);
  assert.equal(head.headers.get("Content-Length"), String(Buffer.byteLength(payload)));
  assert.equal(await head.text(), "");
  assert.equal((await state.request(legacyDirectory + "P0006.geocsv")).status, 404);
  assert.equal((await state.request(legacyDirectory)).status, 404);
  const archive = await (await state.request(root)).text();
  assert.ok(archive.includes(`href="${directory}P0006.csv"`));
  assert.ok(!archive.includes(legacyDirectory));
  const listing = await (await state.request(directory)).text();
  assert.ok(listing.includes(`href="${directory}P0006.csv"`));
  assert.ok(listing.includes(`href="${directory}P0006.mapping.csv"`));
  assert.equal(listing.split(`href="${directory}P0007.mapping.csv"`).length, 2);
  state.data.set(root.slice(1) + "latest.json", JSON.stringify({
    release_id: release, testing_only: true, manifest: `releases/${releasePath}/manifest.json`,
  }));
  assert.equal((await state.request(root + "latest/P0006.geocsv")).status, 404);
  assert.equal((await state.request(root + "latest/P0006.csv")).status, 404);
});

for (const latestPath of ["latest", "latest/"]) {
  test(`${latestPath} redirects browsers and HEAD to the current isolated release without caching`, async () => {
    const state = setup();
    for (const testing of [false, true]) {
      const root = testing ? "/geocsv/testing/" : "/geocsv/";
      const key = `${root.slice(1)}latest.json`;
      for (const id of [release, "2026-11-03T22:29:17.981000Z"]) {
        const selectedPath = id.replaceAll(":", "-");
        state.data.set(key, JSON.stringify({ release_id: id, testing_only: testing, manifest: `releases/${selectedPath}/manifest.json` }));
        for (const method of ["GET", "HEAD"]) {
          const response = await state.request(`${root}${latestPath}`, { method });
          assert.equal(response.status, 302);
          assert.equal(response.headers.get("Location"), `https://bathymetrix.com${root}releases/${selectedPath}/`);
          assert.equal(response.headers.get("Cache-Control"), "no-store, max-age=0");
          assert.equal(response.headers.get("X-MERMAID-Testing"), testing ? "true" : null);
          assert.equal(await response.text(), "");
        }
      }
      assert.equal((await state.request(`${root}${latestPath}`, { method: "POST" })).status, 405);
      state.data.delete(key);
      assert.equal((await state.request(`${root}${latestPath}`)).status, 404);
      state.data.set(key, JSON.stringify({ release_id: release, testing_only: !testing, manifest: `releases/${releasePath}/manifest.json` }));
      assert.equal((await state.request(`${root}${latestPath}`)).status, 503);
    }
    assert.equal(state.entries.size, 0);
  });
}

test("HEAD has content metadata and no body; POST is rejected", async () => {
  const state = setup();
  const response = await state.request(`/geocsv/releases/${releasePath}/P0006.csv`, { method: "HEAD" });
  assert.equal(response.headers.get("Content-Length"), String(Buffer.byteLength(payload)));
  assert.equal(await response.text(), "");
  assert.equal((await state.request("/geocsv/latest.json", { method: "POST" })).status, 405);
});

test("missing storage, malformed pointer and inconsistent manifest are not cached", async () => {
  const state = setup();
  state.data.delete("geocsv/latest.json");
  assert.equal((await state.request("/geocsv/latest.json")).status, 404);
  state.data.set("geocsv/latest.json", "invalid JSON");
  assert.equal((await state.request("/geocsv/latest.json")).status, 503);
  state.data.set("geocsv/latest.json", JSON.stringify({ release_id: release, testing_only: false, manifest: `releases/${releasePath}/manifest.json` }));
  state.data.set(prefix + "manifest.json", JSON.stringify({ release_id: "wrong", testing_only: false, files: [] }));
  assert.equal((await state.request("/geocsv/latest/P0006.csv")).status, 503);
  assert.equal(state.entries.size, 0);
});

test("landing and unrelated routes retain GitHub Pages origin", async () => {
  const state = setup();
  for (const path of ["/geocsv/", "/geocsv/index.html", "/about.html"]) {
    assert.equal(await (await state.request(path)).text(), "GitHub Pages origin");
  }
  assert.equal(state.reads.length, 0);
});


test("testing collection uses isolated objects, pointer and redirects", async () => {
  const state = setup();
  const testPrefix = `geocsv/testing/releases/${releasePath}/`;
  const rc3 = payload.replace(",10000,", ",9000,");
  state.data.set("geocsv/testing/latest.json", JSON.stringify({ release_id: release, testing_only: true, manifest: `releases/${releasePath}/manifest.json` }));
  state.data.set(testPrefix + "manifest.json", JSON.stringify({ release_id: release, testing_only: true, files: [{ filename: "P0006.csv" }] }));
  state.data.set(testPrefix + "P0006.csv", rc3);
  assert.equal(releaseKey(`/geocsv/testing/releases/${releasePath}/P0006.csv`), testPrefix + "P0006.csv");
  const latest = await state.request("/geocsv/testing/latest.json");
  assert.equal((await latest.json()).testing_only, true);
  assert.equal(latest.headers.get("X-MERMAID-Testing"), "true");
  const payloadResponse = await state.request(`/geocsv/testing/releases/${releasePath}/P0006.csv`);
  assert.equal(await payloadResponse.text(), rc3);
  assert.match(payloadResponse.headers.get("Cache-Control"), /immutable.*no-transform/);
  assert.equal(payloadResponse.headers.get("X-MERMAID-Testing"), "true");
  const redirected = await state.request("/geocsv/testing/latest/P0006.csv");
  assert.equal(redirected.headers.get("X-MERMAID-Testing"), "true");
  assert.match(redirected.headers.get("Cache-Control"), /no-store/);
  assert.equal(redirected.headers.get("Location"), `https://bathymetrix.com/geocsv/testing/releases/${releasePath}/P0006.csv`);
  assert.equal((await (await state.request("/geocsv/latest.json")).json()).testing_only, false);
  assert.equal(await (await state.request(`/geocsv/releases/${releasePath}/P0006.csv`)).text(), payload);
});

test("testing pointer rejects production flags without consulting production objects", async () => {
  const state = setup();
  assert.equal((await state.request("/geocsv/testing/latest.json")).status, 404);
  state.data.set("geocsv/testing/latest.json", state.data.get("geocsv/latest.json"));
  assert.equal((await state.request("/geocsv/testing/latest.json")).status, 503);
  assert.equal((await state.request("/geocsv/testing/latest/P0006.csv")).status, 503);
});

test("retired encoded paths cannot be served from an existing cache", async () => {
  const state = setup();
  const path = `/geocsv/testing/releases/${encoded}/P0006.csv`;
  state.entries.set(`https://bathymetrix.com${path}`, new Response("retired cached data"));
  const response = await state.request(path);
  assert.equal(response.status, 404);
  assert.match(response.headers.get("Cache-Control"), /no-store/);
  assert.equal(state.reads.length, 0);
});

test("latest rejects the retired encoded timestamp convention", async () => {
  const state = setup();
  state.data.set("geocsv/testing/latest.json", JSON.stringify({
    release_id: release, testing_only: true, manifest: `releases/${encoded}/manifest.json`,
  }));
  assert.equal((await state.request("/geocsv/testing/latest.json")).status, 503);
  assert.equal((await state.request("/geocsv/testing/latest/P0006.csv")).status, 503);
  assert.equal(state.entries.size, 0);
});

test("archive lists all hosted manifests newest first with exact timestamps and pinned links", async () => {
  const state = setup();
  const newer = "2026-10-30T18:08:32.316000Z";
  const newerPath = newer.replaceAll(":", "-");
  for (const id of [release, newer]) {
    const directory = `geocsv/testing/releases/${id.replaceAll(":", "-")}/`;
    state.data.set(directory + "manifest.json", JSON.stringify({
      release_id: id, testing_only: true, files: [{ filename: "P0006.csv" }, { filename: "P0045.csv" }],
    }));
    state.data.set(directory + "validation.json", "{}");
  }
  state.data.set("geocsv/testing/latest.json", JSON.stringify({
    release_id: newer, testing_only: true, manifest: `releases/${newerPath}/manifest.json`,
  }));
  state.data.set("geocsv/testing/releases/incomplete/P0006.csv", "not yet manifested");
  const response = await state.request("/geocsv/testing/");
  const html = await response.text();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("Content-Type"), /text\/html/);
  assert.match(response.headers.get("Cache-Control"), /no-store/);
  assert.equal(response.headers.get("X-MERMAID-Testing"), "true");
  assert.ok(html.indexOf(`${newerPath}/`) < html.indexOf(`${releasePath}/`));
  assert.match(html, /2026-10-30T18-08-32\.316000Z/);
  assert.match(html, /2026-10-21T22-48-33\.277000001Z/);
  assert.match(html, /Testing only/);
  assert.match(html, /\(latest\)/);
  assert.match(html, new RegExp(`href="/geocsv/testing/releases/${newerPath}/P0045.csv"`));
  assert.match(html, /validation\.json">validation\.json/);
  assert.doesNotMatch(html, /<table|<details/);
  assert.doesNotMatch(html, /incomplete/);
  assert.equal(state.listings.filter(options => options.prefix === "geocsv/testing/releases/").length, 3);
  assert.ok(state.listings.every(options => options.prefix.startsWith("geocsv/testing/releases/") && options.delimiter === "/"));
  assert.ok(state.reads.every(key => key.startsWith("geocsv/testing/")));
  assert.equal(state.entries.size, 0);
});

test("production archive stays separate and empty production is described accurately", async () => {
  const state = setup();
  let response = await state.request("/geocsv/releases/");
  assert.equal(response.headers.get("X-MERMAID-Testing"), null);
  let html = await response.text();
  assert.match(html, /Index of \/geocsv\/releases\//);
  assert.match(html, /<p>Production<\/p>/);
  assert.match(html, new RegExp(`href="/geocsv/releases/${releasePath}/P0006.csv"`));
  assert.doesNotMatch(html, /validation\.json">Validation report/);
  state.data.delete(prefix + "manifest.json");
  state.data.delete("geocsv/latest.json");
  html = await (await state.request("/geocsv/releases/")).text();
  assert.match(html, /No production snapshots are currently available/);
  assert.doesNotMatch(html, /<table>/);
});

test("archive date ordering preserves sub-millisecond precision and optional fractions", async () => {
  const state = setup();
  const ids = ["2026-10-30T18:08:32Z", "2026-10-30T18:08:32.000000001Z", "2026-10-30T18:08:32.000000002Z"];
  for (const id of ids) {
    state.data.set(`geocsv/testing/releases/${id.replaceAll(":", "-")}/manifest.json`, JSON.stringify({
      release_id: id, testing_only: true, files: [],
    }));
  }
  const html = await (await state.request("/geocsv/testing/")).text();
  assert.ok(html.indexOf(ids[2].replaceAll(":", "-")) < html.indexOf(ids[1].replaceAll(":", "-")));
  assert.ok(html.indexOf(ids[1].replaceAll(":", "-")) < html.indexOf(ids[0].replaceAll(":", "-")));
});

test("archive refresh reflects additions and retirement without a latest pointer", async () => {
  const state = setup();
  assert.match(await (await state.request("/geocsv/testing/")).text(), /No testing snapshots/);
  const directory = `geocsv/testing/releases/${releasePath}/`;
  state.data.set(directory + "manifest.json", JSON.stringify({
    release_id: release, testing_only: true, files: [{ filename: "P0006.csv" }],
  }));
  assert.match(await (await state.request("/geocsv/testing/")).text(), /P0006\.csv/);
  state.data.delete(directory + "manifest.json");
  assert.match(await (await state.request("/geocsv/testing/")).text(), /No testing snapshots/);
});

test("archive rejects inconsistent namespaces, identities and unsafe manifest links", async () => {
  const state = setup();
  for (const invalid of [
    { testing_only: false }, { release_id: "wrong-directory" },
    { files: [{ filename: '../escape.csv' }] },
    { files: [{ filename: 'x\" onclick=\"alert(1).csv' }] },
  ]) {
    state.data.set(`geocsv/testing/releases/${releasePath}/manifest.json`, JSON.stringify({
      release_id: release, testing_only: true, files: [], ...invalid,
    }));
    const response = await state.request("/geocsv/testing/");
    assert.equal(response.status, 503);
    assert.match(response.headers.get("Cache-Control"), /no-store/);
  }
});

test("archive aliases and HEAD work; writes remain rejected", async () => {
  const state = setup();
  for (const path of ["/geocsv/testing/", "/geocsv/testing/index.html", "/geocsv/testing/releases/", "/geocsv/releases/"]) {
    const response = await state.request(path, { method: "HEAD" });
    assert.equal(response.status, 200);
    assert.match(response.headers.get("Content-Type"), /text\/html/);
    assert.equal(await response.text(), "");
    assert.equal((await state.request(path, { method: "POST" })).status, 405);
  }
});


test("bundle GET and HEAD preserve compressed bytes, metadata and cache behavior", async () => {
  const state = setup();
  const filename = "MERMAID.geocsv.tar.gz";
  const bytes = Buffer.from([0x1f, 0x8b, 0, 1, 2, 255]);
  state.data.set(prefix + filename, bytes);
  const path = `/geocsv/releases/${releasePath}/${filename}`;
  assert.equal(releaseKey(path), prefix + filename);
  let response = await state.request(path);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
  assert.equal(response.headers.get("Content-Type"), "application/gzip");
  assert.equal(response.headers.get("Content-Disposition"), 'attachment; filename="MERMAID.geocsv.tar.gz"');
  assert.equal(response.headers.get("Content-Encoding"), null);
  assert.match(response.headers.get("Cache-Control"), /immutable.*no-transform/);
  await Promise.all(state.pending);
  const count = state.reads.length;
  assert.deepEqual(Buffer.from(await (await state.request(path)).arrayBuffer()), bytes);
  assert.equal(state.reads.length, count);
  response = await state.request(path, { method: "HEAD" });
  assert.equal(await response.text(), "");
  assert.equal(response.headers.get("Content-Length"), String(bytes.length));
  assert.equal(response.headers.get("Content-Type"), "application/gzip");
  assert.equal((await state.request(`/geocsv/releases/${releasePath}/other.tar.gz`)).status, 404);
});

test("release directories are plain pinned file trees without a latest pointer", async () => {
  const state = setup();
  const directory = `geocsv/testing/releases/${releasePath}/`;
  state.data.set(directory + "manifest.json", JSON.stringify({
    release_id: release, testing_only: true, files: [{ filename: "P0006.csv" }],
  }));
  state.data.set(directory + "validation.json", "{}");
  const path = `/geocsv/testing/releases/${releasePath}/`;
  let response = await state.request(path);
  let html = await response.text();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("X-MERMAID-Testing"), "true");
  assert.match(response.headers.get("Cache-Control"), /no-store/);
  assert.match(html, new RegExp(`href="${path}P0006.csv"`));
  assert.match(html, new RegExp(`href="${path}manifest.json"`));
  assert.match(html, new RegExp(`href="${path}validation.json"`));
  assert.doesNotMatch(html, /MERMAID\.geocsv\.tar\.gz|<table|<details/);
  assert.equal(state.listings.length, 1);
  assert.deepEqual(state.reads, [directory + "manifest.json"]);
  state.data.set(directory + "MERMAID.geocsv.tar.gz", "bundle");
  html = await (await state.request(path)).text();
  assert.match(html, new RegExp(`href="${path}MERMAID.geocsv.tar.gz"`));
  const index = await (await state.request("/geocsv/testing/")).text();
  assert.match(index, new RegExp(`href="${path}"`));
  assert.match(index, /MERMAID\.geocsv\.tar\.gz/);
  response = await state.request(path, { method: "HEAD" });
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "");
  assert.equal((await state.request("/geocsv/testing/releases/missing/")).status, 404);
  assert.equal((await state.request(`/geocsv/testing/releases/${encoded}/`)).status, 404);
  assert.equal((await state.request(`/geocsv/testing/releases/${release}/`)).status, 404);
  assert.equal((await state.request(`/geocsv/releases/${releasePath}/`)).headers.get("X-MERMAID-Testing"), null);
  const bundle = await state.request(path + "MERMAID.geocsv.tar.gz");
  assert.equal(bundle.headers.get("X-MERMAID-Testing"), "true");
});


test("large release pages discover auxiliary links across listing pages without individual object checks", async () => {
  const files = Array.from({ length: 600 }, (_, index) => ({ filename: `P${String(index).padStart(4, "0")}.csv` }));
  const reports = files.slice(0, -1).flatMap(file => {
    const id = file.filename.slice(0, -".csv".length);
    return [`${id}.mapping.csv`, `${id}.diff`];
  });
  reports.push("REMOVED.mapping.csv", "REMOVED.diff", "comparison.json", "validation.json", "MERMAID.geocsv.tar.gz");
  const expectedNames = [...files.map(file => file.filename), "manifest.json", ...reports];
  const storedNames = [...expectedNames, "unexpected.json"];
  const reads = [];
  const listings = [];
  const bucket = {
    get: async key => {
      reads.push(key);
      assert.equal(key, prefix + "manifest.json");
      return { text: async () => JSON.stringify({ release_id: release, testing_only: false, files }) };
    },
    head: async () => assert.fail("Archive pages must not check individual auxiliary objects"),
    list: async options => {
      listings.push(options);
      assert.equal(options.prefix, prefix);
      assert.equal(options.delimiter, "/");
      const offset = Number(options.cursor || 0);
      const end = offset + 1000;
      return { objects: storedNames.slice(offset, end).map(name => ({ key: prefix + name })),
        delimitedPrefixes: [prefix + "nested/"], truncated: end < storedNames.length,
        ...(end < storedNames.length ? { cursor: String(end) } : {}) };
    },
  };
  const path = `/geocsv/releases/${releasePath}/`;
  const response = await handle(new Request(`https://bathymetrix.com${path}`), { GEOCSV: bucket }, {});
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), "no-store, max-age=0");
  const html = await response.text();
  const links = [...html.matchAll(/href="([^"]+)"/g)].map(match => match[1]).filter(link => link.startsWith(path));
  assert.deepEqual(links, expectedNames.sort().map(name => path + name));
  assert.deepEqual(reads, [prefix + "manifest.json"]);
  assert.equal(listings.length, 2);
  assert.equal(listings[1].cursor, "1000");
});


test("publication diffs and mapping CSV are exact immutable objects and listed", async () => {
  const state = setup();
  const files = {
    'P0006.mapping.csv': 'geocsv_line_number,mseed_filename(s)\n111,first.mseed,repeat.mseed\n',
    'P0006.diff': '+100,waveform,,2026-10-21T00:00:00.000000Z,MH,P0006,40,MDH,Q,,,,,12,-150,10000,,2.5,4,,0,synthetic.MER\n',
    'comparison.json': '{"schema_version":1}\n',
    'REMOVED.diff': '-0,removed source row\n',
  };
  for (const [name, body] of Object.entries(files)) {
    state.data.set(prefix + name, body);
    const response = await state.request(`/geocsv/releases/${releasePath}/${name}`);
    assert.equal(response.status, 200);
    assert.equal(await response.text(), body);
    assert.match(response.headers.get('Cache-Control'), /immutable/);
    const head = await state.request(`/geocsv/releases/${releasePath}/${name}`, { method: 'HEAD' });
    assert.equal(head.headers.get('Content-Length'), String(Buffer.byteLength(body)));
    assert.equal(await head.text(), '');
  }
  const listing = await (await state.request(`/geocsv/releases/${releasePath}/`)).text();
  for (const name of Object.keys(files)) assert.ok(listing.includes(name));
});
