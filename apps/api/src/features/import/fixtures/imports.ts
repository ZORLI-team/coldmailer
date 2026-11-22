/**
 * The imports' Workers test harness, on the mailboxes harness (its guards
 * and caller, which record the permissions checked and refuse on request,
 * its fake clock and provisioned workspaces), a messy CSV of the demo's
 * agencies, and a fake Exa from @ce/testing in place of the discovery
 * fetch. Every address is on a reserved `.example` domain; nothing reaches
 * a real host. Fake values only.
 */
import { newId, type Id } from "@ce/core/ids";
import { createLogger } from "@ce/core/logger";
import { createFakeExa, type FakeExa } from "@ce/testing/fakes/exa";
import { env } from "cloudflare:workers";
import { afterAll, beforeAll, beforeEach, expect } from "vitest";
import { createEventRuntime } from "../../../events/runtime.ts";
import { clock, send, type As } from "../../mailboxes/fixtures/mailboxes-api.ts";
import { suppressAddress } from "../../suppression/index.ts";
import { setDiscoveryFetch } from "../discovery/network.ts";

export {
  checked,
  db,
  member,
  provisionedWorkspace,
  send,
  useMailboxesApi,
  type As,
} from "../../mailboxes/fixtures/mailboxes-api.ts";

/**
 * The demo's agencies as a person might export them: a byte order mark,
 * semicolons, quoted values with separators and line breaks, websites
 * rather than domains, mixed case, a blank line, CRLF line ends, and rows
 * that cannot be used.
 */
export const MESSY_CSV = [
  "﻿Company Name;Website;Employees;First name;Last name;Work Email;Job Title;Time zone",
  '"Copperleaf Digital";https://www.CopperleafDigital.example/about;About 40;Priya;Raman;Priya@CopperleafDigital.example;"Head of Finance; billing";Europe/London',
  "Copperleaf Digital;copperleafdigital.example;40;James;Holt;james@copperleafdigital.example;Managing Director;",
  "",
  '"Northwind Studio";northwindstudio.example;"1,200";Daniel;Okafor;daniel@northwindstudio.example;"Operations\nDirector";America/New_York',
  "Lumen Works;not a domain;30;Lena;Fischer;lena@lumenworks.example;Account Director;",
  "Kiln and Co;kilnandco.example;15;Owen;Price;owen at kilnandco;Founder;",
  "Harbor & Pine;harborandpine.example;25;Tom;Becker;tom@harborandpine.example;Founder;Mars/Olympus",
  "Fieldnote Design;fieldnotedesign.example;20;;;;;",
  "Fieldnote again;FIELDNOTEDESIGN.example;;;;;;",
  ";;;;;;;",
].join("\r\n");

/** Imports `body` as `as`; answers the import. */
export async function imported(as: As, body: Record<string, unknown>) {
  const response = await send("POST", "/v1/imports", as, body);
  expect(response.status, await response.clone().text()).toBe(201);
  return await response.json<ImportAnswer>();
}

export interface ImportAnswer {
  id: string;
  rows: number;
  companiesAdded: number;
  contactsAdded: number;
  skipped: { row: number; part: string; reason: string }[];
}

/** Puts `address` on the account-wide suppression list, as an unsubscribe from `workspaceId` would. */
export async function suppressed(workspaceId: Id<"ws">, address: string) {
  await suppressAddress(
    {
      runtime: createEventRuntime(env, { now: () => clock.now() }),
      logger: createLogger({ correlationId: newId("cor"), sink: () => undefined }),
    },
    {
      workspaceId,
      address,
      reason: "unsubscribed",
      contactId: null,
      unsubscribe: null,
      actor: null,
      correlationId: newId("cor"),
    },
  );
}

/** A fake Exa in place of the discovery fetch, fresh for each test. */
export function useFakeExa(): { readonly current: FakeExa } {
  const holder: { current: FakeExa } = { current: createFakeExa() };
  let previous: typeof fetch | null = null;
  beforeAll(() => {
    previous = setDiscoveryFetch((input, init) => holder.current.fetch(input, init));
  });
  beforeEach(() => {
    holder.current = createFakeExa();
  });
  afterAll(() => {
    if (previous !== null) setDiscoveryFetch(previous);
  });
  return holder;
}
