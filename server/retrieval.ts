// Retrieval: embeddings through OpenRouter, stored in node:sqlite, brute-force cosine.
// Why this pick (spec asks for the reason in the PR): zero extra services for a Fiverr
// client's under-hour install (no Postgres, no pgvector extension, no local model
// download); at per-client chunk scale (hundreds to a few thousand) brute-force cosine
// is instant and has no index to corrupt.
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type { Chunk } from "./ingest.ts";

export type Retrieved = Chunk & { score: number };

// node:sqlite is only exposed in its PREFIXED builtin form (measured 2026-12-07: bare
// "sqlite" is absent from module.builtinModules, and vite 5 filters every prefixed
// builtin out of its list). Both a static import AND a /* @vite-ignore */ dynamic import
// die at collection with "Failed to load url sqlite" — vitest's runtime loader resolves
// them through vite anyway. CJS require of the builtin works (proved at the REPL), so
// createRequire keeps vite's import analysis away from it entirely.
const nodeRequire = createRequire(import.meta.url);
const { DatabaseSync } = nodeRequire("node:sqlite");

let DbCtor: any = DatabaseSync;
async function dbCtor(): Promise<any> {
  return DbCtor;
}

export class Store {
  private db: any;

  static async open(path: string): Promise<Store> {
    mkdirSync(dirname(path), { recursive: true }); // a fresh client install has no data/ yet
    const Ctor = await dbCtor();
    return new Store(path, Ctor);
  }

  private constructor(path: string, Ctor: any) {
    this.db = new Ctor(path);
    this.db.exec(`CREATE TABLE IF NOT EXISTS chunks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source TEXT NOT NULL,
      text TEXT NOT NULL,
      embedding TEXT NOT NULL
    )`);
  }

  count(): number {
    const row = this.db.prepare("SELECT COUNT(*) AS n FROM chunks").get() as { n: number };
    return Number(row.n);
  }

  add(chunks: Chunk[], embeddings: number[][]): void {
    if (chunks.length !== embeddings.length) throw new Error("chunks/embeddings length mismatch");
    const insert = this.db.prepare("INSERT INTO chunks (source, text, embedding) VALUES (?, ?, ?)");
    for (let i = 0; i < chunks.length; i++) {
      insert.run(chunks[i].source, chunks[i].text, JSON.stringify(embeddings[i]));
    }
  }

  clear(): void {
    this.db.exec("DELETE FROM chunks");
  }

  topK(questionEmbedding: number[], k = 5): Retrieved[] {
    const rows = this.db
      .prepare("SELECT source, text, embedding FROM chunks")
      .all() as { source: string; text: string; embedding: string }[];
    const scored = rows
      .map((r) => ({ source: r.source, text: r.text, score: cosine(questionEmbedding, JSON.parse(r.embedding) as number[]) }))
      .sort((a, b) => b.score - a.score);
    return scored.slice(0, k);
  }

  close(): void {
    this.db.close();
  }
}

function cosine(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (na === 0 || nb === 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

// OpenRouter embeddings (openai-compatible endpoint). Key read from the environment at
// call time, never stored. Test hook: ASK_BUSINESS_OPENROUTER_BASE_URL (same pattern as
// site-helpdesk's HELPDESK_OPENROUTER_BASE_URL).
export async function embed(texts: string[]): Promise<number[][]> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new Error("OPENROUTER_API_KEY not set");
  const baseURL = process.env.ASK_BUSINESS_OPENROUTER_BASE_URL || "https://openrouter.ai/api/v1";
  const res = await fetch(`${baseURL}/embeddings`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify({ model: "openai/text-embedding-3-small", input: texts }),
  });
  if (!res.ok) throw new Error(`embeddings HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const json = (await res.json()) as { data: { embedding: number[] }[] };
  return json.data.map((d) => d.embedding);
}