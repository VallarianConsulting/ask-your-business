// The server: one process, four routes, config-driven. node:http only — no framework,
// no extra services for the client's install.
//   GET  /            -> test page that loads the widget (one script tag demo)
//   GET  /widget.js   -> the widget itself
//   GET  /config      -> { name, greeting, brandColor } (nothing secret)
//   POST /ask         -> { question } -> { text, citations, unknown } (+ logs)
//   POST /handoff     -> { question, transcript, email } -> { ok }
// Client config path: env ASK_BUSINESS_CLIENT (default config/clients/example.json).
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { loadClientConfig } from "./config.ts";
import { ingestDir } from "./ingest.ts";
import { Store, embed } from "./retrieval.ts";
import { ask, defaultModelFactory } from "./answer.ts";
import { sendHandoff, type HandoffTurn } from "./handoff.ts";
import { logQuestion } from "./log.ts";

const here = dirname(fileURLToPath(import.meta.url));
const clientPath = process.env.ASK_BUSINESS_CLIENT || resolve(here, "../config/clients/example.json");
const cfg = loadClientConfig(clientPath);

const store = await Store.open(process.env.ASK_BUSINESS_DB || resolve(here, "../data/store.sqlite"));

// First run with an empty store: ingest the client's docs (needs the OpenRouter key).
if (store.count() === 0) {
  const chunks = await ingestDir(cfg);
  if (chunks.length > 0) {
    const embs = await embed(chunks.map((c) => c.text));
    store.add(chunks, embs);
    console.log(`ingested ${chunks.length} chunks from ${cfg.docsDir}`);
  }
}

function send(res: any, code: number, body: unknown): void {
  res.writeHead(code, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

async function readJson(req: any): Promise<any> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
}

const server = createServer(async (req, res) => {
  // Route on the path only: a query string (analytics tags, cache-busters) must not
  // turn / into a 404 (measured 2026-12-07: /?fresh=1 404'd against the exact-match route).
  const url = (req.url || "/").split("?")[0];
  try {
    if (req.method === "GET" && url === "/config") {
      return send(res, 200, { name: cfg.name, greeting: cfg.greeting, brandColor: cfg.brandColor });
    }
    if (req.method === "GET" && url === "/widget.js") {
      res.writeHead(200, { "content-type": "application/javascript; charset=utf-8" });
      return res.end(readFileSync(resolve(here, "../widget/widget.js")));
    }
    if (req.method === "GET" && (url === "/" || url === "/index.html")) {
      res.writeHead(200, { "content-type": "text/html" });
      return res.end(
        `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>${cfg.name}</title></head>` +
        `<body><h1>${cfg.name}</h1><p>This page carries the one-script-tag widget.</p>` +
        `<script src="/widget.js"></script></body></html>`,
      );
    }
    if (req.method === "POST" && url === "/ask") {
      const { question } = await readJson(req);
      if (typeof question !== "string" || question.trim() === "") return send(res, 400, { error: "question required" });
      const r = await ask({ question: question.trim(), store, cfg, modelFactory: defaultModelFactory });
      logQuestion(cfg, {
        question: question.trim(),
        answeredFromDocs: r.answeredFromDocs,
        unknown: r.unknown,
        citations: r.citations.length,
        handoff: false,
      });
      return send(res, 200, r);
    }
    if (req.method === "POST" && url === "/handoff") {
      const { question, transcript, email } = await readJson(req);
      const turns: HandoffTurn[] = Array.isArray(transcript)
        ? transcript.filter((t: any) => t && (t.from === "visitor" || t.from === "assistant") && typeof t.text === "string")
        : [];
      if (typeof email !== "string" || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return send(res, 400, { error: "valid email required" });
      const r = await sendHandoff(cfg, String(question || ""), turns, email);
      logQuestion(cfg, {
        question: String(question || ""),
        answeredFromDocs: false,
        unknown: true,
        citations: 0,
        handoff: r.ok,
      });
      return send(res, r.ok ? 200 : 502, r);
    }
    return send(res, 404, { error: "not found" });
  } catch (err) {
    console.error(err);
    return send(res, 500, { error: String(err).slice(0, 200) });
  }
});

const port = Number(process.env.ASK_BUSINESS_PORT || 8787);
server.listen(port, () => console.log(`ask-your-business serving ${cfg.name} on :${port}`));