// Lead capture + human handoff (spec item 3): email the conversation to the client's
// address via SMTP from config. Credentials are read from the environment at call time
// (the client's own env file / secret store) — never from the config file.
import nodemailer from "nodemailer";
import type { ClientConfig } from "./config.ts";

export type HandoffTurn = { from: "visitor" | "assistant"; text: string };

export type HandoffResult = { ok: boolean; detail: string };

export async function sendHandoff(
  cfg: ClientConfig,
  question: string,
  transcript: HandoffTurn[],
  visitorEmail: string,
): Promise<HandoffResult> {
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!host || !user || !pass) {
    return { ok: false, detail: "SMTP_HOST/SMTP_USER/SMTP_PASS not set in the environment" };
  }
  const port = Number(process.env.SMTP_PORT || 465);

  const body = [
    `Handoff for ${cfg.name}`,
    `Visitor email: ${visitorEmail}`,
    `Question that triggered handoff: ${question}`,
    "",
    "Conversation:",
    ...transcript.map((t) => `${t.from === "visitor" ? "Visitor" : "Assistant"}: ${t.text}`),
  ].join("\n");

  try {
    const transport = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: { user, pass },
    });
    const info = await transport.sendMail({
      from: process.env.SMTP_FROM || user,
      to: cfg.handoffEmail,
      subject: `[${cfg.name}] Website chat handoff — ${visitorEmail}`,
      text: body,
    });
    return { ok: true, detail: `sent messageId=${info.messageId}` };
  } catch (err) {
    return { ok: false, detail: `send failed: ${String(err).slice(0, 200)}` };
  }
}