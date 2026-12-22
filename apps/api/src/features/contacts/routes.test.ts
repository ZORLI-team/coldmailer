// T-050: the contacts API. A company's addresses are answered with where each
// came from, when it was checked and whether it may be enrolled (AC-F039-3,
// AC-F039-4). Reading them needs resources.read.
import { REVERIFY_EMAIL_AFTER_DAYS } from "@ce/core/constants";
import { newId } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import { checked } from "../mailboxes/fixtures/mailboxes-api.ts";
import {
  clock,
  contactSetUp,
  extraction,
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
  it("CL-SEC-01 addresses need resources.read", async () => {
    const setUp = await contactSetUp();
    const owner = member(setUp.workspaceId);
    const emails = `/v1/contacts/emails?companyId=${setUp.companyId}`;
    checked.length = 0;
    expect((await send("GET", emails, owner)).status).toBe(200);
    expect(checked).toContain("resources.read");
    expect((await send("GET", emails, { ...owner, deny: "resources.read" as const })).status).toBe(
      403,
    );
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
