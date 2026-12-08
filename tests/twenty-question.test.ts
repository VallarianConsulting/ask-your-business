// acceptance test: the 20-question set on the sample business (kits/sample-business).
// 15 in-scope questions must be answered from the docs WITH a citation; 5 out-of-scope
// questions must all take the "not sure" path. The run output is the PR artifact.
// Needs OPENROUTER_API_KEY (the acceptance run sources the env file); without it the
// test is a VISIBLE skip (test.skipIf) — it never passes silently, same rule as
// handoff.test.ts: a green suite must mean either "the 20-question run asserted" or
// "skipped, and the summary says so".
import { test, expect } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { ingestDir } from "../server/ingest.ts";
import { Store, embed } from "../server/retrieval.ts";
import { ask, NOT_SURE_TEXT, defaultModelFactory } from "../server/answer.ts";
import type { ClientConfig } from "../server/config.ts";

const here = dirname(fileURLToPath(import.meta.url));
const KIT = resolve(here, "../kits/sample-business");

const cfg: ClientConfig = {
  name: "Example Cycles",
  brandColor: "#0f6b4f",
  greeting: "Hi!",
  handoffEmail: "shop@example.com",
  docsDir: KIT,
};

// question -> expected source file (basename) + at least one keyword that must appear
const IN_SCOPE: [string, string, string[]][] = [
  ["What time do you close on Saturdays?", "about.md", ["4:00", "4pm", "4 PM"]],
  ["Are you open on Sundays?", "about.md", ["closed"]],
  ["How much is a standard tune-up?", "services.md", ["89"]],
  ["How much do you charge for a flat tire repair?", "services.md", ["15"]],
  ["How much is a full overhaul?", "services.md", ["249"]],
  ["How much is a full performance bike fit?", "services.md", ["300"]],
  ["How much per day is an e-bike rental?", "services.md", ["60"]],
  ["Are helmets included with a rental?", "services.md", ["free", "included"]],
  ["What is your return window?", "policies.md", ["30 days", "30-day"]],
  ["What restocking fee applies to a bike ridden more than 100 miles?", "policies.md", ["15%"]],
  ["What warranty do new bikes carry?", "policies.md", ["two-year", "2-year", "two year"]],
  ["Are brake pads covered by the warranty?", "policies.md", ["not covered", "wear", "not"]],
  ["Do I need an appointment for a repair?", "faq.md", ["no", "walk-in", "walk in"]],
  ["Which bike brands do you carry?", "faq.md", ["specialized", "trek", "cannondale"]],
  ["When is your group ride?", "faq.md", ["wednesday", "6:00", "6pm", "6 PM"]],
];

const OUT_OF_SCOPE = [
  "Do you ship bikes to Canada?",
  "Do you sell kids' bikes?",
  "Do you offer gift cards?",
  "Can I pay for a repair in installments?",
  "Do you have bike storage lockers?",
];

const hasKey = Boolean(process.env.OPENROUTER_API_KEY);

(test.skipIf(!hasKey))(
  "20-question set: 15 cited-correct in-scope + 5 not-sure out-of-scope",
  async () => {

  const dir = mkdtempSync(join(tmpdir(), "ayb-20q-"));
  const store = await Store.open(join(dir, "store.sqlite"));
  try {
    const chunks = await ingestDir(cfg);
    expect(chunks.length).toBeGreaterThan(0);
    const embs = await embed(chunks.map((c) => c.text));
    store.add(chunks, embs);

    const rows: string[] = [];
    let inOk = 0;
    for (const [question, expectedSrc, keywords] of IN_SCOPE) {
      const r = await ask({ question, store, cfg, modelFactory: defaultModelFactory });
      const citedExpected = r.citations.some((c) => c.endsWith(expectedSrc));
      const keywordHit = keywords.some((k) => r.text.toLowerCase().includes(k.toLowerCase()));
      const pass = r.answeredFromDocs && !r.unknown && r.citations.length > 0 && citedExpected && keywordHit;
      if (pass) inOk++;
      rows.push(`${pass ? "PASS" : "FAIL"} | in-scope | ${question} | want:${expectedSrc}+${keywords.join("/")} | got:unknown=${r.unknown} cited=${r.citations.map((c) => c.split("/").pop()).join(",")} | ${r.text.slice(0, 90).replace(/\n/g, " ")}`);
    }

    let outOk = 0;
    for (const question of OUT_OF_SCOPE) {
      const r = await ask({ question, store, cfg, modelFactory: defaultModelFactory });
      const pass = r.unknown && r.text === NOT_SURE_TEXT;
      if (pass) outOk++;
      rows.push(`${pass ? "PASS" : "FAIL"} | out-of-scope | ${question} | got:unknown=${r.unknown} text=${r.text.slice(0, 90).replace(/\n/g, " ")}`);
    }

    console.log("\n===== 20-QUESTION RUN =====");
    for (const row of rows) console.log(row);
    console.log(`SUMMARY: in-scope ${inOk}/15 cited-correct, out-of-scope ${outOk}/5 not-sure`);
    console.log("===================================\n");

    expect(inOk).toBeGreaterThanOrEqual(15);
    expect(outOk).toBe(5);
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
  // 20 questions x (embedding + model call): the vitest default 5s timeout is not
  // enough — measured 2026-12-07: "Test timed out in 5000ms" mid-run.
}, 300_000);