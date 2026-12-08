// gate fix: the launcher button rendered as mojibake
// ("ðŸ'¬") because widget.js was served without a charset, and the house rule is no
// emoji icons in UI. The launcher must be an inline SVG (white on the brand colour)
// with aria-label "Chat with us", and widget.js must be served as UTF-8.
// This test runs the real widget.js against a stub DOM — no browser needed.
import { test, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const WIDGET = resolve(here, "../widget/widget.js");

function makeEl(tag: string) {
  return {
    tagName: tag,
    className: "",
    textContent: "",
    innerHTML: "",
    placeholder: "",
    style: {} as Record<string, string>,
    attrs: {} as Record<string, string>,
    childNodes: [] as any[],
    setAttribute(name: string, value: string) {
      this.attrs[name] = value;
    },
    appendChild(child: any) {
      this.childNodes.push(child);
      return child;
    },
    addEventListener() {},
    focus() {},
    remove() {},
  };
}

function runWidget(): any[] {
  const created: any[] = [];
  const document = {
    currentScript: null,
    head: makeEl("head"),
    body: makeEl("body"),
    createElement(tag: string) {
      const el = makeEl(tag);
      created.push(el);
      return el;
    },
  };
  // The widget is one IIFE that only touches `document` at load time (fetch lives
  // inside handlers), so a stub document is enough to build the UI.
  const src = readFileSync(WIDGET, "utf8");
  new Function("document", src)(document);
  return created;
}

test("launcher: no non-ASCII text, inline SVG, aria-label 'Chat with us'", () => {
  const created = runWidget();
  const fab = created.find((e) => e.className === "ayb-fab");
  expect(fab, "the floating button must exist").toBeTruthy();

  const launcherText = `${fab.textContent} ${fab.innerHTML}`;
  expect(launcherText, "launcher carries no non-ASCII characters (no emoji icons)")
    .not.toMatch(/[^\x00-\x7F]/);
  expect(fab.innerHTML, "the icon is an inline SVG").toContain("<svg");
  expect(fab.attrs["aria-label"]).toBe("Chat with us");
});

test("server serves widget.js as application/javascript; charset=utf-8", () => {
  const lines = readFileSync(resolve(here, "../server/index.ts"), "utf8").split("\n");
  const routeIdx = lines.findIndex((l) => l.includes('url === "/widget.js"'));
  expect(routeIdx, "the widget.js route exists").toBeGreaterThan(-1);
  const block = lines.slice(routeIdx, routeIdx + 3).join("\n");
  expect(block).toContain("application/javascript");
  expect(block, "served as UTF-8 so text in the widget cannot mojibake").toContain("charset=utf-8");
});