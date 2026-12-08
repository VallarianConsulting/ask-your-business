/* ask-your-business widget — ONE script tag, zero dependencies.
 * <script src="https://YOUR-HOST/widget.js"></script>
 * Floating button + chat panel; brand colour, greeting from /config; answers render
 * with citation sources; "not sure" offers the human handoff with an email capture.
 * Responsive: comfortable at 390px and 1440px (the two widths the spec checks live).
 */
(function () {
  "use strict";
  var script = document.currentScript;
  // Keep the trailing slash: every call site concatenates BASE + "config" etc.
  // (measured 2026-12-07: stripping it produced "http://host18787config" -> fetch threw
  // -> the widget silently fell back to the generic greeting. The fallback worked, but
  // the brand colour and greeting never arrived.)
  var BASE = script ? new URL("/", script.src).href : "/";
  var OPEN = false;
  var TRANSCRIPT = [];

  var style = document.createElement("style");
  style.textContent = [
    // Default brand colour behind the white icon: /config overrides it on first open,
    // but before that arrives the button must not be white-on-light-grey (measured 2026-12-07).
    ".ayb-fab{position:fixed;right:20px;bottom:20px;width:56px;height:56px;border-radius:50%;border:0;background:#0f6b4f;color:#fff;font-size:24px;cursor:pointer;z-index:2147483000;box-shadow:0 4px 14px rgba(0,0,0,.25)}",
    ".ayb-panel{position:fixed;right:20px;bottom:88px;width:360px;max-width:calc(100vw - 32px);height:520px;max-height:calc(100vh - 120px);background:#fff;border-radius:12px;box-shadow:0 8px 30px rgba(0,0,0,.3);display:none;flex-direction:column;overflow:hidden;z-index:2147483000;font-family:system-ui,-apple-system,sans-serif}",
    "@media (max-width:480px){.ayb-panel{right:8px;bottom:84px;width:calc(100vw - 16px);height:calc(100vh - 110px)}}",
    ".ayb-head{padding:12px 14px;color:#fff;font-weight:600}",
    ".ayb-log{flex:1;overflow-y:auto;padding:10px;font-size:14px}",
    ".ayb-msg{margin:6px 0;padding:8px 10px;border-radius:10px;max-width:85%;white-space:pre-wrap;word-wrap:break-word}",
    ".ayb-user{background:#e8f0fe;margin-left:auto}",
    ".ayb-bot{background:#f1f3f4}",
    ".ayb-cite{font-size:11px;color:#5f6368;margin-top:4px}",
    ".ayb-row{display:flex;padding:8px;gap:6px;border-top:1px solid #eee}",
    ".ayb-input{flex:1;padding:8px;border:1px solid #ccc;border-radius:8px;font-size:14px}",
    ".ayb-send{padding:8px 14px;border:0;border-radius:8px;color:#fff;cursor:pointer}",
    ".ayb-mail{display:flex;flex-direction:column;gap:6px;padding:10px}",
  ].join("\n");
  document.head.appendChild(style);

  var fab = document.createElement("button");
  fab.className = "ayb-fab";
  // Inline SVG chat icon, white on the brand colour (the fab background comes from
  // /config). House rule: no emoji icons in UI — and the emoji used to render as
  // mojibake when the file was served without a charset (measured 2026-12-07).
  fab.innerHTML =
    '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path>' +
    "</svg>";
  fab.setAttribute("aria-label", "Chat with us");

  var panel = document.createElement("div");
  panel.className = "ayb-panel";
  var head = document.createElement("div");
  head.className = "ayb-head";
  var log = document.createElement("div");
  log.className = "ayb-log";
  var row = document.createElement("div");
  row.className = "ayb-row";
  var input = document.createElement("input");
  input.className = "ayb-input";
  input.placeholder = "Ask a question…";
  var sendBtn = document.createElement("button");
  sendBtn.className = "ayb-send";
  sendBtn.textContent = "Send";
  row.appendChild(input);
  row.appendChild(sendBtn);
  panel.appendChild(head);
  panel.appendChild(log);
  panel.appendChild(row);

  function addMsg(cls, text, citations) {
    var div = document.createElement("div");
    div.className = "ayb-msg " + cls;
    div.textContent = text;
    if (citations && citations.length) {
      var c = document.createElement("div");
      c.className = "ayb-cite";
      c.textContent = "Sources: " + citations.map(function (s) { return s.split("/").pop(); }).join(", ");
      div.appendChild(c);
    }
    log.appendChild(div);
    log.scrollTop = log.scrollHeight;
    return div;
  }

  function offerHandoff() {
    var box = document.createElement("div");
    box.className = "ayb-mail";
    var label = document.createElement("div");
    label.textContent = "Want a human? Leave your email and the team will follow up.";
    label.style.fontSize = "13px";
    var mail = document.createElement("input");
    mail.className = "ayb-input";
    mail.type = "email";
    mail.placeholder = "you@example.com";
    var btn = document.createElement("button");
    btn.className = "ayb-send";
    btn.textContent = "Send to team";
    btn.onclick = function () {
      var email = mail.value.trim();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { mail.style.borderColor = "red"; return; }
      btn.disabled = true;
      fetch(BASE + "handoff", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question: TRANSCRIPT.length ? TRANSCRIPT[0].text : "", transcript: TRANSCRIPT, email: email }),
      }).then(function (r) { return r.json(); }).then(function () {
        box.remove();
        addMsg("ayb-bot", "Thanks — your message is with the team.");
      }).catch(function () {
        btn.disabled = false;
        addMsg("ayb-bot", "Sorry, the handoff failed. Please email us directly.");
      });
    };
    box.appendChild(label);
    box.appendChild(mail);
    box.appendChild(btn);
    log.appendChild(box);
    log.scrollTop = log.scrollHeight;
  }

  function askIt(question) {
    TRANSCRIPT.push({ from: "visitor", text: question });
    addMsg("ayb-user", question);
    input.disabled = true;
    sendBtn.disabled = true;
    var thinking = addMsg("ayb-bot", "…");
    fetch(BASE + "ask", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ question: question }),
    }).then(function (r) { return r.json(); }).then(function (r) {
      thinking.remove();
      TRANSCRIPT.push({ from: "assistant", text: r.text });
      addMsg("ayb-bot", r.text, r.citations);
      if (r.unknown) offerHandoff();
      input.disabled = false;
      sendBtn.disabled = false;
      input.focus();
    }).catch(function () {
      thinking.remove();
      addMsg("ayb-bot", "Sorry, something went wrong. Please try again.");
      input.disabled = false;
      sendBtn.disabled = false;
    });
  }

  sendBtn.onclick = function () {
    var q = input.value.trim();
    if (!q) return;
    input.value = "";
    askIt(q);
  };
  input.addEventListener("keydown", function (e) { if (e.key === "Enter") sendBtn.onclick(); });

  fab.onclick = function () {
    OPEN = !OPEN;
    panel.style.display = OPEN ? "flex" : "none";
    if (OPEN && !log.childNodes.length) {
      fetch(BASE + "config").then(function (r) { return r.json(); }).then(function (c) {
        head.textContent = c.name || "Chat";
        // The head text is white (.ayb-head color:#fff) — it needs the brand colour
        // behind it or it is invisible on the white panel (measured 2026-12-07).
        head.style.background = c.brandColor || "#0f6b4f";
        fab.style.background = c.brandColor || "#0f6b4f";
        sendBtn.style.background = c.brandColor || "#0f6b4f";
        addMsg("ayb-bot", c.greeting || "Hi! How can I help?");
      }).catch(function () {
        head.textContent = "Chat";
        addMsg("ayb-bot", "Hi! How can I help?");
      });
    }
  };

  document.body.appendChild(fab);
  document.body.appendChild(panel);
})();