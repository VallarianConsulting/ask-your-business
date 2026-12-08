// spec red test: chunking must not cut a fact in half.
// Measured 2026-12-07: the fixed 800-char window split "Helmets" across a chunk
// boundary in kits/sample-business/services.md — the retrieved chunk read
// "s are included free with every rental." and the model answered the helmet
// question with "I'm not sure" even though the doc answers it plainly.
import { test, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { chunkText } from "../server/ingest.ts";

const here = dirname(fileURLToPath(import.meta.url));
const SERVICES = resolve(here, "../kits/sample-business/services.md");

test("the sample kit's helmet fact survives chunking whole", () => {
  const text = readFileSync(SERVICES, "utf8");
  const chunks = chunkText(text, "services.md");
  const joined = chunks.map((c) => c.text).join("\n");
  // No chunk may start mid-word because of a boundary cut...
  for (const c of chunks) {
    expect(c.text).not.toMatch(/^s are included/);
  }
  // ...and the fact itself must appear intact in some single chunk.
  const whole = chunks.some((c) => c.text.includes("Helmets are included free with every rental."));
  expect(whole, "the helmet sentence must live whole in one chunk").toBe(true);
  expect(joined).toContain("Helmets are included free with every rental.");
});

test("a line straddling the chunk budget stays in one piece", () => {
  // 700 chars of filler, then a 200-char line: the window used to cut the line at 100.
  const line = "X-ray specs: ".padEnd(200, "y");
  const text = "z".repeat(700) + "\n" + line + "\nend.";
  const chunks = chunkText(text, "t.md");
  const intact = chunks.some((c) => c.text.includes(line));
  expect(intact, "an over-budget line is moved whole, not sliced").toBe(true);
});