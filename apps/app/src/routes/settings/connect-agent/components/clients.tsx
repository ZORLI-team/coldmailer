/**
 * "Pick your agent" (T-095; boards ConnectAgent and MobileAgent): each
 * client's steps to add the MCP address as a remote server and sign in
 * through BuildBase, then a first question to try. Cursor's steps carry
 * the mcp.json entry with this instance's own address. The tabs are the
 * design system's (ce-tabs) with the ARIA tabs pattern written here: @ce/ui's
 * Radix Tabs would join the app's initial JavaScript, which is near its
 * budget (CR-114).
 */
import { BRAND } from "@ce/brand";
import { Button, TextLink } from "@ce/ui";
import { useRef, useState, type KeyboardEvent } from "react";
import { GUIDES } from "../../../../components/guide/links.ts";
import { copyText } from "../../../../lib/copy-text.ts";
import { KeepRunning } from "./keep-running.tsx";
import { aw, type AgentKey } from "./messages.ts";
import { t } from "../../../../messages/index.ts";

/** Claude's connectors page, where a custom connector is added. */
const CLAUDE_CONNECTORS = "https://claude.ai/settings/connectors";

const CLIENTS = ["claude", "chatgpt", "cursor", "other"] as const;
export type Client = (typeof CLIENTS)[number];

/** The mcp.json entry Cursor reads, with this instance's address. */
export function cursorSettings(endpoint: string): string {
  const name = BRAND.name.toLowerCase();
  return JSON.stringify({ mcpServers: { [name]: { url: endpoint } } }, null, 2);
}

function Step({ title, hint }: { title: AgentKey; hint?: AgentKey }) {
  return (
    <li>
      <strong>{aw(title)}</strong>
      {hint === undefined ? null : <span className="ui-small ce-agent__muted">{aw(hint)}</span>}
    </li>
  );
}

function CursorSettings({ endpoint }: { endpoint: string | null }) {
  if (endpoint === null) return null;
  const settings = cursorSettings(endpoint);
  return (
    <>
      <pre className="ce-code ce-agent__code">
        <code>{settings}</code>
      </pre>
      <Button
        variant="secondary"
        aria-label={aw("cursor.2.copyNamed")}
        onClick={() => {
          copyText(settings, aw("cursor.2.copied"), aw("address.copyFailed"));
        }}
      >
        {aw("cursor.2.copy")}
      </Button>
    </>
  );
}

function Steps({ client, endpoint }: { client: Client; endpoint: string | null }) {
  const first = `${client}.1` as const;
  return (
    <ol className="ce-agent__steps">
      <Step title={first} hint={`${client}.1.hint`} />
      {client === "cursor" ? (
        <li>
          <strong>{aw("cursor.2")}</strong>
          <CursorSettings endpoint={endpoint} />
        </li>
      ) : (
        <Step title={`${client}.2`} hint={`${client}.2.hint`} />
      )}
      <Step title={`${client}.3`} hint={`${client}.3.hint`} />
      <li>
        <strong>{aw("try")}</strong>
        <code className="ce-agent__try">{aw("try.prompt")}</code>
      </li>
    </ol>
  );
}

const tabId = (client: Client) => `agent-tab-${client}`;
const PANEL_ID = "agent-client-steps";

function nextClient(current: Client, key: string): Client | null {
  const index = CLIENTS.indexOf(current);
  const last = CLIENTS.length - 1;
  const to =
    key === "ArrowRight"
      ? (index + 1) % CLIENTS.length
      : key === "ArrowLeft"
        ? (index + last) % CLIENTS.length
        : key === "Home"
          ? 0
          : key === "End"
            ? last
            : null;
  return to === null ? null : (CLIENTS[to] ?? null);
}

export function Clients({ endpoint }: { endpoint: string | null }) {
  const [current, setCurrent] = useState<Client>("claude");
  const list = useRef<HTMLDivElement>(null);
  const onKeyDown = (event: KeyboardEvent) => {
    const next = nextClient(current, event.key);
    if (next === null) return;
    event.preventDefault();
    setCurrent(next);
    list.current?.querySelector<HTMLElement>(`#${tabId(next)}`)?.focus();
  };
  return (
    <section className="ce-agent__card ce-agent__clients" aria-labelledby="agent-clients">
      <h2 id="agent-clients" className="ui-title ce-agent__clients-head">
        {aw("clients.heading")}
      </h2>
      <div
        ref={list}
        role="tablist"
        aria-label={aw("clients.label")}
        className="ce-tabs ce-agent__tabs"
        onKeyDown={onKeyDown}
      >
        {CLIENTS.map((client) => (
          <button
            key={client}
            id={tabId(client)}
            type="button"
            role="tab"
            className="ce-tab"
            aria-selected={client === current}
            aria-controls={PANEL_ID}
            tabIndex={client === current ? 0 : -1}
            onClick={() => {
              setCurrent(client);
            }}
          >
            {aw(`client.${client}`)}
          </button>
        ))}
      </div>
      <div
        id={PANEL_ID}
        role="tabpanel"
        aria-labelledby={tabId(current)}
        tabIndex={0}
        className="ce-agent__panel"
      >
        <Steps client={current} endpoint={endpoint} />
        <KeepRunning client={current} />
        <div className="ce-agent__links">
          {current === "claude" ? (
            <Button asChild variant="secondary">
              <a href={CLAUDE_CONNECTORS} target="_blank" rel="noreferrer noopener">
                {aw("claude.open")} <span className="ce-sr-only">{t("link.newTab")}</span>
              </a>
            </Button>
          ) : null}
          <TextLink
            standalone
            size="label"
            className="ce-agent__link"
            href={GUIDES.agent}
            external
            externalHint={t("link.newTab")}
          >
            {aw("guide")}
          </TextLink>
        </div>
      </div>
    </section>
  );
}
