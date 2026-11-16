// T-050: the contacts API. Finders and verifiers are off by default and
// their keys stay in the vault, answered masked (AC-F039-2); a company's
// addresses are answered with where each came from, when it was checked and
// whether it may be enrolled (AC-F039-3, AC-F039-4). Reading providers needs
// settings.read, keys settings.update and a recent sign-in, addresses
// resources.read.
import { FAKE_HUNTER_KEY } from "@ce/testing/fakes/hunter";
import { REVERIFY_EMAIL_AFTER_DAYS } from "@ce/core/constants";
import { newId } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import { checked } from "../mailboxes/fixtures/mailboxes-api.ts";
import {
  clock,
  contactSetUp,
  extraction,
  hunter,
  member,
  researched,
  send,
  server,
  useContacts,
  useResearch,
} from "./fixtures/contacts.ts";

useResearch();
useContacts();

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const KEY = "/v1/contacts/providers/hunter/key";

interface Email {
  address: string;
  name: string | null;
  title: string | null;
  source: string;
  sourceDetail: string | null;
  status: string;
  checkedAt: number;
  recheckDue: boolean;
  enrollable: boolean;
}

describe("/v1/contacts", () => {
  it("CL-SEC-01 providers need settings.read, keys settings.update and a recent sign-in, addresses resources.read", async () => {
    const setUp = await contactSetUp();
    const owner = member(setUp.workspaceId);
    checked.length = 0;
    expect((await send("GET", "/v1/contacts/providers", owner)).status).toBe(200);
    expect(checked).toContain("settings.read");
    const denied = { ...owner, deny: "settings.update" as const };
    expect((await send("PUT", KEY, denied, { key: FAKE_HUNTER_KEY })).status).toBe(403);
    expect((await send("DELETE", KEY, denied)).status).toBe(403);
    expect(
      (await send("PUT", KEY, { ...owner, stale: true }, { key: FAKE_HUNTER_KEY })).status,
    ).toBe(403);
    const emails = `/v1/contacts/emails?companyId=${setUp.companyId}`;
    expect((await send("GET", emails, { ...owner, deny: "resources.read" as const })).status).toBe(
      403,
    );
    expect(
      (await send("GET", "/v1/contacts/providers", { ...owner, deny: "settings.read" as const }))
        .status,
    ).toBe(403);
  });

  it("AC-F039-2 every finder and verifier is off by default; a saved key is answered masked and can be forgotten", async () => {
    const setUp = await contactSetUp();
    const as = member(setUp.workspaceId);
    const off = await send("GET", "/v1/contacts/providers", as);
    expect(await off.json()).toEqual({
      items: [
        {
          provider: "hunter",
          kind: "finder",
          name: "Hunter",
          enabled: false,
          key: null,
          ready: false,
        },
        {
          provider: "zerobounce",
          kind: "verifier",
          name: "ZeroBounce",
          enabled: false,
          key: null,
          ready: false,
        },
      ],
    });
    const saved = await send("PUT", KEY, as, { key: FAKE_HUNTER_KEY });
    expect(saved.status).toBe(200);
    const text = await saved.text();
    expect(text).not.toContain(FAKE_HUNTER_KEY);
    const body = JSON.parse(text) as { items: { provider: string; key: string | null }[] };
    expect(body).toMatchObject({
      items: [{ provider: "hunter", enabled: false, ready: false }, {}],
    });
    expect(body.items[0]?.key?.endsWith("0000")).toBe(true);
    const current = await send("GET", "/v1/settings/contact_finding", as);
    const { version } = (await current.json<{ setting: { version: number } }>()).setting;
    const value = { acceptRisky: false, allowFreeMail: false, finders: ["hunter"], verifiers: [] };
    expect((await send("PUT", "/v1/settings/contact_finding", as, { value, version })).status).toBe(
      200,
    );
    const ready = await send("GET", "/v1/contacts/providers", as);
    expect(await ready.json()).toMatchObject({
      items: [{ provider: "hunter", enabled: true, ready: true }, {}],
    });
    const forgotten = await send("DELETE", KEY, as);
    expect(await forgotten.json()).toMatchObject({ items: [{ key: null, ready: false }, {}] });
    expect((await send("PUT", "/v1/contacts/providers/nobody/key", as, { key: "x" })).status).toBe(
      400,
    );
    expect(hunter.requested).toEqual([]);
  });

  it("AC-F039-4 answers each address with its source, check date and whether it may be enrolled", async () => {
    const setUp = await contactSetUp();
    server.reply({ content: extraction({ evidence: [] }) });
    await researched(setUp);
    const as = member(setUp.workspaceId);
    const path = `/v1/contacts/emails?companyId=${setUp.companyId}`;
    const list = await send("GET", path, as);
    expect(list.status).toBe(200);
    const { items } = await list.json<{ items: Email[] }>();
    expect(items.map((item) => [item.name, item.source, item.status, item.enrollable])).toEqual([
      ["James Okafor", "pattern", "valid", true],
      ["Priya Shah", "page", "valid", true],
      ["Tom Becker", "page", "valid", true],
    ]);
    expect(items[1]).toMatchObject({
      address: `priya.shah@${setUp.domain}`,
      title: "Founder",
      sourceDetail: `https://${setUp.domain}/team`,
      checkedAt: clock.now(),
      recheckDue: false,
    });
    clock.advance(REVERIFY_EMAIL_AFTER_DAYS * MS_PER_DAY);
    const later = await (await send("GET", path, as)).json<{ items: Email[] }>();
    expect(later.items.every((item) => item.recheckDue)).toBe(true);
  });

  it("answers 404 for a company the workspace does not have", async () => {
    const setUp = await contactSetUp();
    const response = await send(
      "GET",
      `/v1/contacts/emails?companyId=${newId("co")}`,
      member(setUp.workspaceId),
    );
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ error: { code: "contacts.company_not_found" } });
  });
});
