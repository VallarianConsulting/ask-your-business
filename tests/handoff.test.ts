// The handoff email must actually land. Sends a real conversation to
// HANDOFF_TEST_TO (shop@example.com) over the SMTP creds in the environment.
// Without creds the test is a VISIBLE skip (test.skipIf) — it never passes silently: a green
// suite must mean either "mail sent and asserted" or "skipped, and the summary says so".
// Receipt in the real inbox is confirmed by a human.
import { test, expect } from "vitest";
import { sendHandoff } from "../server/handoff.ts";
import type { ClientConfig } from "../server/config.ts";

const hasCreds = Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

(test.skipIf(!hasCreds))(
  "handoff: conversation emails to the configured address",
  async () => {
    const to = process.env.HANDOFF_TEST_TO || "shop@example.com";
    const cfg: ClientConfig = {
      name: "Example Cycles",
      brandColor: "#0f6b4f",
      greeting: "Hi!",
      handoffEmail: to,
      docsDir: "/nonexistent",
    };
    const r = await sendHandoff(
      cfg,
      "How much is a full overhaul?",
      [
        { from: "visitor", text: "How much is a full overhaul?" },
        { from: "assistant", text: "A full overhaul is $249. [3]" },
        { from: "visitor", text: "Please have someone call me." },
      ],
      "visitor@example.com",
    );
    console.log(`HANDOFF RESULT: ok=${r.ok} detail=${r.detail} (to ${to})`);
    expect(r.ok).toBe(true);
  },
);