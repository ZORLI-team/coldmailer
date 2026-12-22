/**
 * The script inside the "What needs you" card (CR-159). It runs in the
 * host's sandboxed frame, never in the Worker, so it is kept as text: a
 * bundled function would carry the bundler's helpers with it. It speaks the
 * MCP Apps protocol (2026-01-26) over `postMessage` by hand, which D-018
 * asks for instead of a new package: the handshake, the host's theme, the
 * tool's result, the card's height, opening a link and reading again.
 *
 * Every value it shows was written by the workspace or by a prospect, so it
 * goes in as text (`textContent`), never as HTML (CL-SEC-04). It opens only
 * http(s) links, and it calls no tool but the read-only one it was made for.
 */
export const NEEDS_YOU_SCRIPT = String.raw`
(() => {
  "use strict";
  const card = document.getElementById("card");
  const text = JSON.parse(document.getElementById("text").textContent);
  const root = document.documentElement;
  const pending = new Map();
  let nextId = 1;
  let args = {};
  let host = {};
  let canRefresh = false;
  let lastHeight = 0;

  const post = (message) => window.parent.postMessage({ jsonrpc: "2.0", ...message }, "*");
  const notify = (method, params) => post({ method, params });
  const request = (method, params) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      post({ id, method, params });
    });

  const element = (tag, className, words) => {
    const made = document.createElement(tag);
    if (className) made.className = className;
    if (words !== undefined) made.textContent = words;
    return made;
  };
  const isLink = (url) => typeof url === "string" && /^https?:\/\//.test(url);

  function say(words) {
    const old = document.getElementById("note");
    if (old) old.remove();
    const note = element("p", "note", words);
    note.id = "note";
    note.setAttribute("role", "status");
    card.append(note);
  }

  async function open(url) {
    try {
      const answer = await request("ui/open-link", { url });
      if (answer && answer.isError) throw new Error("refused");
    } catch {
      if (window.openai && window.openai.openExternal) window.openai.openExternal({ href: url });
      else say(text.linkBlocked + " " + url);
    }
  }

  function link(className, url) {
    const made = element("a", className);
    made.href = url;
    made.target = "_blank";
    made.rel = "noopener noreferrer";
    made.addEventListener("click", (event) => {
      event.preventDefault();
      void open(url);
    });
    return made;
  }

  function row(item) {
    const line = element("li");
    const box = isLink(item.app_url) ? link("row", item.app_url) : element("div", "row");
    const words = element("span", "words");
    words.append(element("span", "title", String(item.title)));
    if (item.detail) words.append(element("span", "detail", String(item.detail)));
    box.append(words);
    if (isLink(item.app_url)) box.append(element("span", "action", String(item.action)));
    line.append(box);
    return line;
  }

  function time(value) {
    const options = { hour: "numeric", minute: "2-digit" };
    try {
      return new Date(value).toLocaleTimeString(host.locale, { ...options, timeZone: host.timeZone });
    } catch {
      return new Date(value).toLocaleTimeString(undefined, options);
    }
  }

  function footer(data) {
    const foot = element("div", "foot");
    if (data.checkedAt) foot.append(element("span", "detail", text.checked + " " + time(data.checkedAt)));
    if (canRefresh) {
      const again = element("button", "again", text.refresh);
      again.type = "button";
      again.addEventListener("click", () => void refresh(again));
      foot.append(again);
    }
    if (isLink(data.app_url)) {
      const app = link("app", data.app_url);
      app.textContent = text.openApp;
      foot.append(app);
    }
    return foot;
  }

  function show(data) {
    const items = Array.isArray(data.items) ? data.items : [];
    const missing = Array.isArray(data.unavailable) ? data.unavailable : [];
    const parts = [element("h1", "", text.heading)];
    if (items.length > 0) {
      const list = element("ul");
      list.append(...items.map(row));
      parts.push(list);
    } else if (missing.length === 0) parts.push(element("p", "clear", text.allClear));
    if (missing.length > 0) parts.push(element("p", "note", text.missing + " " + missing.join(", ") + "."));
    parts.push(footer(data));
    card.replaceChildren(...parts);
    card.removeAttribute("aria-busy");
  }

  function fail(words) {
    card.replaceChildren(element("h1", "", text.heading), element("p", "note", words));
    card.removeAttribute("aria-busy");
  }

  /** The tool's answer: its structured content, or the same facts from its first text block. */
  function dataOf(result) {
    if (!result || result.isError) return null;
    if (result.structuredContent) return result.structuredContent;
    try {
      return JSON.parse(result.content[0].text);
    } catch {
      return null;
    }
  }

  async function refresh(button) {
    button.disabled = true;
    try {
      const data = dataOf(await request("tools/call", { name: text.tool, arguments: args }));
      if (data === null) throw new Error("refused");
      show(data);
      const again = card.querySelector(".again");
      if (again) again.focus();
    } catch {
      button.disabled = false;
      say(text.refreshFailed);
    }
  }

  function applyHost(changed) {
    host = { ...host, ...changed };
    if (changed.theme === "light" || changed.theme === "dark") root.style.colorScheme = changed.theme;
    const variables = (changed.styles && changed.styles.variables) || {};
    for (const [name, value] of Object.entries(variables))
      if (name.startsWith("--") && typeof value === "string") root.style.setProperty(name, value);
    if (host.locale) root.lang = host.locale;
    const inset = changed.safeAreaInsets;
    if (inset)
      for (const side of ["top", "right", "bottom", "left"])
        root.style.setProperty("--inset-" + side, (Number(inset[side]) || 0) + "px");
  }

  function sendSize() {
    const { width, height } = root.getBoundingClientRect();
    if (Math.ceil(height) === lastHeight) return;
    lastHeight = Math.ceil(height);
    notify("ui/notifications/size-changed", { width: Math.ceil(width), height: lastHeight });
  }

  const heard = {
    "ui/notifications/tool-input": (params) => {
      args = params.arguments || {};
    },
    "ui/notifications/tool-result": (params) => {
      const data = dataOf(params);
      if (data === null) fail(text.failed);
      else show(data);
    },
    "ui/notifications/tool-cancelled": () => fail(text.cancelled),
    "ui/notifications/host-context-changed": applyHost,
  };

  window.addEventListener("message", (event) => {
    const message = event.data;
    if (event.source !== window.parent || !message || message.jsonrpc !== "2.0") return;
    if (message.method === undefined) {
      const waiting = pending.get(message.id);
      pending.delete(message.id);
      if (!waiting) return;
      if (message.error) waiting.reject(new Error(message.error.message));
      else waiting.resolve(message.result);
    } else if (message.id !== undefined) {
      if (message.method === "ping" || message.method === "ui/resource-teardown")
        post({ id: message.id, result: {} });
      else post({ id: message.id, error: { code: -32601, message: "Method not found" } });
    } else if (Object.hasOwn(heard, message.method)) heard[message.method](message.params || {});
  });

  request("ui/initialize", {
    protocolVersion: "2026-01-26",
    appInfo: { name: text.tool, version: "1.0.0" },
    appCapabilities: { availableDisplayModes: ["inline"] },
  }).then(
    (result) => {
      canRefresh = Boolean(result.hostCapabilities && result.hostCapabilities.serverTools);
      applyHost(result.hostContext || {});
      notify("ui/notifications/initialized", {});
      new ResizeObserver(sendSize).observe(root);
      sendSize();
    },
    () => fail(text.failed),
  );
})();
`;
