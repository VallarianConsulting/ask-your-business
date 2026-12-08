// Answer: retrieve top chunks, answer only from them with citations; "not sure" outside
// them (spec item 2). The off-state (nothing retrieved) is a canned path with NO model
// call — that is what makes "delete the docs, every question is not-sure" provable.
//
// Relevance is decided by the model against the retrieved excerpts (strict grounding
// prompt), NOT by a hard cosine cut: embedding-space baselines are model-dependent, and
// a wrong constant silently breaks real answers. topK=5 + the prompt is the gate; the
// 20-question run is the proof it holds.
import { streamText } from "ai";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { embed, type Store } from "./retrieval.ts";
import type { ClientConfig } from "./config.ts";

export const NOT_SURE_TEXT = "I'm not sure. Want me to pass this to the team?";
export const MODEL_ID = "anthropic/claude-haiku-5.5";

export type Answer = {
  text: string;
  citations: string[];
  unknown: boolean;
  answeredFromDocs: boolean;
};

export type AskDeps = {
  question: string;
  store: Store;
  cfg: ClientConfig;
  // Injected so tests can prove the model is never called in the off-state.
  modelFactory: () => any;
};

export function defaultModelFactory(): any {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new Error("OPENROUTER_API_KEY not set");
  const baseURL = process.env.ASK_BUSINESS_OPENROUTER_BASE_URL || undefined;
  return createOpenRouter({
    apiKey: key,
    ...(baseURL ? { baseURL } : {}),
    // Same request settings as site-helpdesk's sdk-chat: real cost reporting, no
    // provider data collection.
    extraBody: { usage: { include: true }, provider: { data_collection: "deny" } },
  }).chat(MODEL_ID);
}

function groundingSystem(cfg: ClientConfig, context: string): string {
  return [
    `You are ${cfg.name}'s website assistant.`,
    "Answer the visitor's question using ONLY the numbered excerpts from the client's own documents below.",
    "Cite by appending the excerpt number in square brackets, like [1], after each fact you take from them.",
    "Never invent prices, hours, policies, stock, or any fact that is not in the excerpts.",
    `If the excerpts do not contain the answer, reply exactly: ${NOT_SURE_TEXT} — and nothing else.`,
    "",
    "Excerpts:",
    context,
  ].join("\n");
}

export async function ask(deps: AskDeps): Promise<Answer> {
  const { question, store, cfg, modelFactory } = deps;

  // Off-state: nothing in the store -> canned not-sure, no embedding call, no model call.
  if (store.count() === 0) {
    return { text: NOT_SURE_TEXT, citations: [], unknown: true, answeredFromDocs: false };
  }

  const [qEmb] = await embed([question]);
  const hits = store.topK(qEmb, 5);
  if (hits.length === 0) {
    return { text: NOT_SURE_TEXT, citations: [], unknown: true, answeredFromDocs: false };
  }

  const context = hits
    .map((h, i) => `[${i + 1}] (source: ${h.source})\n${h.text}`)
    .join("\n\n");

  const result = streamText({
    model: modelFactory(),
    system: groundingSystem(cfg, context),
    prompt: question,
  });
  const text = (await result.text).trim();

  // Citations = the excerpt numbers the answer actually referenced, mapped to sources.
  const cited = [...text.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1]));
  const citations = [
    ...new Set(cited.filter((n) => n >= 1 && n <= hits.length)),
  ].map((n) => hits[n - 1].source);

  const unknown = text === NOT_SURE_TEXT;
  return { text, citations, unknown, answeredFromDocs: !unknown };
}