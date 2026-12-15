# ask-your-business

A website chatbot that answers visitors **only from the client's own documents**, with
citations. Outside the docs it says *"I'm not sure. Want me to pass this to the team?"*
— never invented prices, hours, or policies. It captures the visitor's email and hands
the conversation to a human. One `<script>` tag installs it.

**Hire us:** [Ask Your Business on Upwork](https://www.upwork.com/services/product/2132883549645547132) · [Watch the demo](https://youtu.be/us80lOwN9qk)

## What you get

- **Ingest**: PDF, DOCX, markdown/txt files and/or up to 50 URLs → chunks stored with
  their source. Retrieval = OpenRouter embeddings + `node:sqlite`, brute-force cosine.
  Why this pick: zero extra services for your install (no Postgres, no pgvector, no local
  model download); at per-client scale brute-force cosine is instant and has no index to
  corrupt.
- **Answer**: Vercel AI SDK (`streamText`) over OpenRouter (`anthropic/claude-haiku-5.5`).
  Every answer cites the source chunks it used.
  Nothing relevant retrieved → the canned not-sure path, with **no model call at all**.
- **Handoff**: the conversation emails to your address over SMTP (creds from the
  environment, never from the config file).
- **Widget**: one script tag — floating button + chat panel, responsive at 390px and
  1440px, brand colour and greeting from your config.
- **Logs**: every question, answered-from-docs or not, in a JSONL file for your weekly
  report.

## Install in under an hour

1. **Prereqs**: Node ≥ 22 (uses the built-in `node:sqlite`), an OpenRouter API key,
   SMTP credentials.
2. `npm install`
3. Copy `config/clients/example.json` to `config/clients/<client>.json` and fill in:
   `name`, `brandColor`, `greeting`, `handoffEmail`, `docsDir` (your documents),
   optionally `urls`.
4. Put the client's docs in a folder (PDF/DOCX/MD/TXT).
5. Export the secrets — **environment, never the config file**:
   `OPENROUTER_API_KEY`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`.
6. `ASK_BUSINESS_CLIENT=config/clients/<client>.json npx tsx server/index.ts`
   — first boot ingests the docs (embeddings are called once per chunk).
7. On the client's site, paste:
   `<script src="https://YOUR-HOST/widget.js"></script>`

## Prove it works (the acceptance run)

- `npm test` — the 20-question set on the sample business (`kits/sample-business`):
  15 in-scope questions must be answered from the docs **with a citation**, 5 out-of-scope
  questions must all take the not-sure path. Credentialed tests run for real when the env
  file is present and are a **visible skip** when it is not — never a silent pass.
- **Off-state**: with no docs ingested, every question takes the not-sure path and the
  model is never called (`tests/off-state.test.ts` proves it — delete the docs and the
  answers cannot invent).

## Measured results

- 20-question acceptance run against the sample business (live OpenRouter, Node 24):
  **15/15** in-scope questions answered from the docs with citations, **5/5** out-of-scope
  questions took the not-sure path.
- Handoff email delivered end-to-end over SMTP and confirmed by message id in the receiving
  mailbox (nodemailer 10.6.4).
- Full suite: **8/8 green** (Node 24, vitest 3).

## One business-info source per client (shared with the AI receptionist)

The `docsDir` in a client config points at the client's business-info directory — about, FAQ,
hours, prices, policies — and that SAME directory is the one source both Vallarian products read:
the chatbot ingests it here, and the AI receptionist (the ai-voice-receptionist package) uploads
it to Vapi's knowledge base via its `businessInfoDir`. One directory, two products, no second copy
to drift.

- **The shared sample**: `kits/vallarian-demo/` — the Vallarian demo business, canonical here.
  Both products' demo installs point at it by path; it is never forked per product.
  (`config/clients/vallarian-demo.json` points at it; its brand colour is a demo placeholder.)
- **The shared rule**: *"I'm not sure. Want me to pass this to the team?"* — the canonical
  not-sure wording (`server/answer.ts` `NOT_SURE_TEXT`). The receptionist's assistant carries the
  same line verbatim in its system prompt, and its tests pin it.

## Layout

```
server/   config.ts ingest.ts retrieval.ts answer.ts handoff.ts log.ts index.ts
widget/   widget.js        (the one script tag)
config/   clients/*.json   (one file per client, no code edits)
kits/     sample-business/ (the sample docs the acceptance run uses)
          vallarian-demo/  (the shared sample: one source per client, read by BOTH products)
tests/    off-state / 20-question / handoff
```

## Not in scope (by spec)

WhatsApp/Messenger channels and voice.

---

© Vallarian. All rights reserved.