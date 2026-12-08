// Ingest: client docs -> chunks with their source (spec item 1).
// PDF via pdf-parse, DOCX via mammoth, markdown/txt natively — existing libraries only
// (house rule). Both CJS packages load through createRequire for the same reason
// retrieval.ts does for node:sqlite: vite's import analysis is not trusted with them.
// URLs (config `urls`, up to 50 — validated in config.ts) are fetched here: one bad URL
// is logged and skipped, never allowed to sink the rest of the ingest.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import type { ClientConfig } from "./config.ts";

const nodeRequire = createRequire(import.meta.url);
// pdf-parse's index.js runs a debug file-read when module.parent is null (which an ESM
// import makes it) and crashes; the lib entry is the known-good load path.
const pdfParse = nodeRequire("pdf-parse/lib/pdf-parse.js");
const mammoth = nodeRequire("mammoth");

export type Chunk = { text: string; source: string };

const CHUNK_CHARS = 800;

// Line-aware chunking: a fixed 800-char window cut facts in half (measured 2026-12-07:
// "Helmets" split across a boundary, the retrieved chunk read "s are included free with
// every rental." and the model answered "I'm not sure" to a question the doc answers).
// Lines are packed whole into <=CHUNK_CHARS chunks; a line longer than the whole budget
// is split at word boundaries (hard cut only when it has none). Chunks under 40 chars
// are dropped — same floor as before.
export function chunkText(text: string, source: string): Chunk[] {
  const out: Chunk[] = [];
  const push = (piece: string) => {
    const t = piece.trim();
    if (t.length >= 40) out.push({ text: t, source });
  };
  let cur = "";
  for (const line of text.split("\n")) {
    if (line.length > CHUNK_CHARS) {
      push(cur);
      cur = "";
      let rest = line;
      while (rest.length > CHUNK_CHARS) {
        let cut = rest.lastIndexOf(" ", CHUNK_CHARS);
        if (cut <= 0) cut = CHUNK_CHARS; // no space in budget: hard cut
        push(rest.slice(0, cut));
        rest = rest.slice(cut + 1);
      }
      cur = rest;
      continue;
    }
    if (cur.length + 1 + line.length > CHUNK_CHARS) {
      push(cur);
      cur = "";
    }
    cur = cur ? `${cur}\n${line}` : line;
  }
  push(cur);
  return out;
}

function walkDocs(dir: string): string[] {
  // Returns readable doc files; a missing dir yields [] (the off-state is a state, not an error).
  try {
    if (!statSync(dir).isDirectory()) return [];
  } catch {
    return [];
  }
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    const st = statSync(p);
    if (st.isDirectory()) out.push(...walkDocs(p));
    else if (/\.(md|txt|pdf|docx)$/i.test(entry)) out.push(p);
  }
  return out.sort();
}

export async function ingestDir(cfg: ClientConfig): Promise<Chunk[]> {
  const chunks: Chunk[] = [];
  for (const file of walkDocs(cfg.docsDir)) {
    if (/\.pdf$/i.test(file)) {
      const data = await pdfParse(readFileSync(file));
      chunks.push(...chunkText(String(data.text || ""), file));
    } else if (/\.docx$/i.test(file)) {
      const res = await mammoth.extractRawText({ path: file });
      chunks.push(...chunkText(String(res.value || ""), file));
    } else {
      chunks.push(...chunkText(readFileSync(file, "utf8"), file));
    }
  }
  for (const url of cfg.urls || []) {
    const text = await fetchUrlText(url);
    if (text !== null) chunks.push(...chunkText(text, url));
  }
  return chunks;
}

// Fetch one URL and reduce it to page text. Returns null (and logs) on any failure —
// a client's dead link must not take the whole ingest down. 15 s bound, 2 MB cap.
async function fetchUrlText(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(15_000),
      headers: { "user-agent": "ask-your-business-ingest (+client config)" },
      redirect: "follow",
    });
    if (!res.ok) {
      console.warn(`ingest: ${url} returned HTTP ${res.status} — skipped`);
      return null;
    }
    const ctype = res.headers.get("content-type") || "";
    if (ctype && !/text\/|html|xml|markdown|plain/i.test(ctype)) {
      console.warn(`ingest: ${url} is ${ctype} — skipped (not a text page)`);
      return null;
    }
    const body = (await res.text()).slice(0, 2_000_000);
    return htmlToText(body);
  } catch (err) {
    console.warn(`ingest: ${url} failed — skipped (${String(err).slice(0, 120)})`);
    return null;
  }
}

// HTML -> text without a new dependency: drop script/style/noscript blocks and
// comments, turn tags into breaks, decode the entities that actually show up in
// client pages, collapse whitespace. Good enough for FAQ/policy pages; the chunks
// keep their source URL either way.
export function htmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<\/(p|div|h[1-6]|li|tr|section|article)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/[ \t\r]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}
