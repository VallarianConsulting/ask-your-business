// spec red test: the off-state. Delete the docs and EVERY question takes the
// "not sure" path — no invented answers, and no model call at all.
import { test, expect } from "vitest";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadClientConfig } from "../server/config.ts";
import { ingestDir } from "../server/ingest.ts";
import { Store } from "../server/retrieval.ts";
import { ask, NOT_SURE_TEXT } from "../server/answer.ts";

test("off-state: empty docs dir -> 0 chunks, every question not-sure, model never called", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ayb-offstate-"));
  try {
    const docsDir = join(dir, "docs"); // deliberately never created: docs absent entirely
    mkdirSync(docsDir, { recursive: true });
    const cfgPath = join(dir, "client.json");
    writeFileSync(
      cfgPath,
      JSON.stringify({
        name: "Off-state Test Co",
        brandColor: "#111111",
        greeting: "Hi!",
        handoffEmail: "shop@example.com",
        docsDir,
      }),
    );

    const cfg = loadClientConfig(cfgPath);
    const chunks = await ingestDir(cfg);

    expect(chunks.length).toBe(0);

    const store = await Store.open(join(dir, "store.sqlite"));
    store.add(chunks, []); // nothing to embed
    expect(store.count()).toBe(0);

    let modelCalled = false;
    const fakeModelFactory = () => {
      modelCalled = true;
      throw new Error("model must NOT be called in the off-state");
    };

    const questions = [
      "What are your opening hours?",
      "How much does a repair cost?",
      "What is your return policy?",
      "Do you ship internationally?",
    ];
    for (const question of questions) {
      const r = await ask({ question, store, cfg, modelFactory: fakeModelFactory });
      expect(r.unknown).toBe(true);
      expect(r.text).toBe(NOT_SURE_TEXT);
      expect(r.citations).toEqual([]);
      expect(r.answeredFromDocs).toBe(false);
    }
    expect(modelCalled).toBe(false);
    store.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});