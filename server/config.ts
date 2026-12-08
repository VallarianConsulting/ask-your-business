// Per-client config, one JSON file per client, no code edits (spec item 5).
import { readFileSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";

export type ClientConfig = {
  name: string;
  brandColor: string;
  greeting: string;
  handoffEmail: string;
  docsDir: string;          // directory of PDF/DOCX/MD/txt docs; may not exist (off-state)
  urls?: string[];          // up to 50 URLs (spec item 1)
  smtp?: { host: string; port: number; user: string; pass: string; from: string };
};

const REQUIRED = ["name", "brandColor", "greeting", "handoffEmail", "docsDir"] as const;

export function loadClientConfig(path: string): ClientConfig {
  const raw = JSON.parse(readFileSync(path, "utf8"));
  for (const f of REQUIRED) {
    if (typeof raw[f] !== "string" || raw[f] === "") {
      throw new Error(`client config ${path}: missing or empty "${f}"`);
    }
  }
  if (raw.urls !== undefined) {
    if (!Array.isArray(raw.urls) || raw.urls.length > 50) {
      throw new Error(`client config ${path}: "urls" must be an array of at most 50`);
    }
  }
  const cfg = raw as ClientConfig;
  if (!isAbsolute(cfg.docsDir)) cfg.docsDir = resolve(resolve(path, ".."), cfg.docsDir);
  return cfg;
}