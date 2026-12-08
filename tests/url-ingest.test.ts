// spec red test: spec item 1 — "the client gives docs ... and/or up to 50 URLs".
// The config validates `urls` and the README advertises them, so ingestDir must actually
// fetch them, keep the page text as chunks with the URL as the source, and never let one
// bad URL take the whole ingest down. Served from a local server: no outward network.
import { test, expect } from "vitest";
import { createServer } from "node:http";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AddressInfo } from "node:net";
import { loadClientConfig } from "../server/config.ts";
import { ingestDir } from "../server/ingest.ts";

const PAGE = `<!doctype html><html><head><title>Harbor Coffee</title>
<script>window.junk = "this must not be ingested";</script>
<style>.junk { color: red; }</style></head>
<body><h1>Harbor Coffee</h1>
<p>We open at 7:00 AM every day and close at 6:00 PM.</p>
<p>House espresso is $4 a cup; drip is $3.</p>
<script>more("junk two")</script></body></html>`;

test("urls in client config are fetched, text kept with the URL as source, junk stripped", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ayb-urls-"));
  const docsDir = join(dir, "docs"); // no doc files: the URL is the only source
  mkdirSync(docsDir, { recursive: true });

  // Local page server: one good page, one that 500s.
  const server = createServer((req, res) => {
    if (req.url === "/bad") {
      res.writeHead(500, { "content-type": "text/plain" });
      return res.end("boom");
    }
    res.writeHead(200, { "content-type": "text/html" });
    res.end(PAGE);
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  try {
    const cfgPath = join(dir, "client.json");
    writeFileSync(
      cfgPath,
      JSON.stringify({
        name: "URL Test Co",
        brandColor: "#111111",
        greeting: "Hi!",
        handoffEmail: "shop@example.com",
        docsDir,
        urls: [`${base}/page`, `${base}/bad`], // the bad URL must not sink the good one
      }),
    );

    const cfg = loadClientConfig(cfgPath);
    const chunks = await ingestDir(cfg);

    // The good page's text is in, with the URL as the source.
    const pageChunks = chunks.filter((c) => c.source === `${base}/page`);
    expect(pageChunks.length).toBeGreaterThan(0);
    const all = pageChunks.map((c) => c.text).join("\n");
    expect(all).toContain("7:00 AM");
    expect(all).toContain("$4 a cup");
    // <script>/<style> content is not page text and must not be ingested.
    expect(all).not.toContain("junk");
    // The failing URL yields no chunks but did not throw.
    expect(chunks.filter((c) => c.source === `${base}/bad`)).toEqual([]);
  } finally {
    server.close();
    rmSync(dir, { recursive: true, force: true });
  }
});