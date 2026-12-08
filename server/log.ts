// Logs (spec item 6): every question plus whether it was answered from the docs, for
// the client's weekly report. One JSONL file per client, append-only.
import { appendFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type { ClientConfig } from "./config.ts";

export type LogRow = {
  ts: string;
  question: string;
  answeredFromDocs: boolean;
  unknown: boolean;
  citations: number;
  handoff: boolean;
};

export function logPath(cfg: ClientConfig): string {
  return process.env.ASK_BUSINESS_LOG_DIR || `${cfg.docsDir}/../logs/${cfg.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.jsonl`;
}

export function logQuestion(cfg: ClientConfig, row: Omit<LogRow, "ts">): void {
  const p = logPath(cfg);
  mkdirSync(dirname(p), { recursive: true });
  appendFileSync(p, JSON.stringify({ ts: new Date().toISOString(), ...row }) + "\n");
}