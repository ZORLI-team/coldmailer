/**
 * What the own site signal tests share (CR-180), on the angle writer's
 * harness: the two unlike products, defining a signal, Northwind's site
 * showing one, and what the companies API then says. Fake values only.
 */
import { expect } from "vitest";
import { CAREERS, HOME, SERVICES } from "../../../../workflows/research/fixtures/research.ts";
import {
  ANGLE_PROMPT,
  angleExtraction,
  cleanAngle,
  FIT_PROMPT,
  fitAnswer,
  send,
  server,
  web,
  type AngleSetUp,
} from "../../../angles/fixtures/angles.ts";
import { member } from "../../../models/fixtures/models.ts";
import { CONTENT } from "../../../personas/fixtures/personas.ts";

export type Member = ReturnType<typeof member>;
export interface Signal {
  id: string;
  name: string;
  words: string[];
  addresses: string[];
  inFirstEmails: boolean;
  version: number;
}
export interface Seen {
  id: string;
  status: string;
  quote: string | null;
}

/** The two products: what each looks for, and the words of a page that shows it. */
export const PRODUCTS = [
  {
    product: "a tool for developers",
    signal: { name: "Has a public SDK", words: ["SDK"], addresses: ["codehost.example"] },
    html: `<p>Install our SDK in a minute</p>`,
    quote: "Install our SDK in a minute",
  },
  {
    product: "software for dentists",
    signal: { name: "Offers implants", words: ["dental implants"], addresses: [] },
    html: `<p>Dental implants and whitening</p>`,
    quote: "Dental implants and whitening",
  },
] as const;
export const [DEVELOPERS, DENTISTS] = PRODUCTS;

export const BASE = "/v1/site-signals";

export async function define(as: Member, input: Record<string, unknown>): Promise<Signal> {
  const response = await send("POST", BASE, as, input);
  expect(response.status).toBe(201);
  return await response.json<Signal>();
}

export const codeOf = async (response: Response) =>
  [response.status, (await response.json<{ error: { code: string } }>()).error.code] as const;

/** Northwind's site with `html` at the end of its services page. */
export function siteWith(domain: string, html: string) {
  web.site(domain, {
    pages: {
      "/": HOME,
      "/services": SERVICES.replace("</body>", `${html}</body>`),
      "/careers": CAREERS,
    },
  });
}

/** Gives the set-up's persona these rules, as its next version. */
export async function withRules(setUp: AngleSetUp, as: Member, rules: Record<string, string[]>) {
  const saved = await send("PUT", `/v1/personas/${setUp.persona.id}`, as, {
    ...CONTENT,
    offerId: setUp.offerId,
    version: setUp.persona.version,
    siteSignals: { ...rules, why: null },
  });
  expect(saved.status).toBe(200);
  const { version } = await saved.json<{ version: number }>();
  return { ...setUp, persona: { ...setUp.persona, version } };
}

export function modelAnswers(score = 82) {
  server.reply({ content: angleExtraction() });
  server.reply({ match: FIT_PROMPT, content: fitAnswer(score) });
  server.reply({ match: ANGLE_PROMPT, content: cleanAngle() });
}

export const anglePrompt = () =>
  server.calls.find((call) => ANGLE_PROMPT.test(call.prompt))?.prompt ?? "";

export async function seenAt(setUp: AngleSetUp, id: string): Promise<Seen | undefined> {
  const response = await send("GET", `/v1/companies/${setUp.companyId}`, member(setUp.workspaceId));
  return (await response.json<{ ownSignals: Seen[] }>()).ownSignals.find((each) => each.id === id);
}

export async function listedIds(as: Member, query: string): Promise<string[]> {
  const response = await send("GET", `/v1/companies${query}`, as);
  expect(response.status).toBe(200);
  return (await response.json<{ items: { id: string }[] }>()).items.map((each) => each.id);
}

export const check = async (as: Member, id: string) => {
  const response = await send("POST", `${BASE}/${id}/check`, as, {});
  expect(response.status).toBe(200);
  return await response.json<{ checked: number; found: number; notKept: number; next: null }>();
};
