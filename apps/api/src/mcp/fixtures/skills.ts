/**
 * An MCP client of protocol 2026-07-28 that loads skills as a host does
 * (CR-181): it lists them, and reads each file against its digest and size.
 * With a second product, unlike the harness's own. Fake values only.
 */
import { expect } from "vitest";
import type { WebhooksApi } from "../../http/routes/webhooks/buildbase/fixtures/webhooks-api.ts";
import type { SkillEntry } from "../skills/build.ts";
import { ENDPOINT } from "./mcp.ts";
import { answered, PERSONA } from "./outreach.ts";

const VERSION = "2026-07-28";

export const DENTAL_OFFER = {
  name: "ChairFill",
  oneLiner: "ChairFill fills cancelled dental appointments from a waiting list.",
  productUrl: "https://chairfill.example/",
  valueProps: ["Texts the next patient when a slot opens"],
  proofPoints: [],
  pricing: { text: "Secret floor price 40", published: false },
};
export const DENTAL_PERSONA = {
  ...PERSONA,
  name: "Practice manager",
  companies: {
    industries: ["Dental practices"],
    employeesMin: 5,
    employeesMax: null,
    locations: ["Canada"],
    why: null,
  },
  signals: { values: ["Opening a second location"], why: null },
  siteSignals: { required: ["online_booking"], excluded: [], boosted: ["google_ads"], why: null },
};

export interface Answer {
  result?: Record<string, unknown> & {
    skills?: SkillEntry[];
    skill?: SkillEntry;
    contents?: { uri: string; mimeType: string; text: string }[];
    capabilities?: { extensions?: Record<string, unknown>; resources?: unknown };
  };
  error?: { code: number; message: string };
}

/** One request as a client of protocol 2026-07-28 sends it. */
export async function modern(
  api: WebhooksApi,
  token: string | null,
  method: string,
  params: Record<string, unknown> = {},
  options: { query?: string; headers?: Record<string, string> } = {},
): Promise<{ status: number; body: Answer }> {
  const headers = new Headers({
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
    "MCP-Protocol-Version": VERSION,
    "Mcp-Method": method,
    ...(typeof params["uri"] === "string" ? { "Mcp-Name": params["uri"] } : {}),
    ...options.headers,
  });
  if (token !== null) headers.set("Authorization", `Bearer ${token}`);
  const _meta = {
    "io.modelcontextprotocol/protocolVersion": VERSION,
    "io.modelcontextprotocol/clientCapabilities": {},
  };
  const response = await api.app.request(
    `${ENDPOINT}${options.query ?? ""}`,
    {
      method: "POST",
      headers,
      body: JSON.stringify({ jsonrpc: "2.0", id: 7, method, params: { ...params, _meta } }),
    },
    api.workerEnv,
  );
  return { status: response.status, body: await response.json<Answer>() };
}

export async function listed(
  api: WebhooksApi,
  token: string,
  query?: string,
): Promise<SkillEntry[]> {
  const { body } = await modern(
    api,
    token,
    "skills/list",
    {},
    query === undefined ? {} : { query },
  );
  return body.result?.skills ?? [];
}

/** Every file of the skill by path, each checked against its digest and size as a host does. */
export async function load(
  api: WebhooksApi,
  token: string,
  entry: SkillEntry,
): Promise<Record<string, string>> {
  const files: Record<string, string> = {};
  for (const { uri, digest, size } of entry.resources) {
    const { body } = await modern(api, token, "resources/read", { uri });
    const text = body.result?.contents?.[0]?.text ?? "";
    const bytes = new TextEncoder().encode(text);
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    const hex = Array.from(hash, (byte) => byte.toString(16).padStart(2, "0")).join("");
    expect({ digest: `sha256:${hex}`, size: bytes.byteLength }).toEqual({ digest, size });
    files[uri.replace(entry.uri.replace(/SKILL\.md$/, ""), "")] = text;
  }
  return files;
}

export async function saved(api: WebhooksApi, token: string, offer: object, persona: object) {
  const { id: offerId } = await answered(api, token, "create_offer", { offer });
  const made = await answered(api, token, "create_persona", {
    persona: { ...persona, offerId },
    scope: "shared",
  });
  return { offerId: String(offerId), personaId: String(made["id"]) };
}
