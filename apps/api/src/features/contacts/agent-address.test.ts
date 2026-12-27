// CR-243: an address a member's agent gave is kept as the agent's, whether it
// edited the person or imported them, until a person saves it.
import { describe, expect, it } from "vitest";
import { AGENT_WRITER, WRITTEN_BY_HEADER } from "../approval/written.ts";
import { call } from "../mailboxes/fixtures/mailboxes-api.ts";
import {
  contactSetUp,
  LITTLE_SAID,
  knownPerson,
  member,
  peopleOf,
  researched,
  send,
  useContacts,
  useResearch,
} from "./fixtures/contacts.ts";

useResearch();
useContacts();

type As = ReturnType<typeof member>;

const byAgent = (method: string, path: string, as: As, body: unknown) =>
  call(path, as, {
    method,
    headers: { "Content-Type": "application/json", [WRITTEN_BY_HEADER]: AGENT_WRITER },
    body: JSON.stringify(body),
  });

describe("an address an agent gave", () => {
  it("CR-243 stays the agent's until a person saves the same address", async () => {
    const setUp = await contactSetUp();
    const as = member(setUp.workspaceId);
    const contactId = await knownPerson(setUp.workspaceId, setUp.companyId, {
      name: "Daniel Okafor",
      email: null,
    });
    const path = `/v1/contacts/${contactId}`;
    const email = `dan@${setUp.domain}`;
    const source = async () =>
      (await peopleOf(setUp.workspaceId, setUp.companyId)).emails.map((row) => [
        row.address,
        row.source,
        row.reason,
      ]);
    expect((await byAgent("PATCH", path, as, { email })).status).toBe(200);
    expect(await source()).toEqual([[email, "agent", "given_by_agent"]]);
    // The agent cannot confirm its own address, and other changes confirm nothing.
    expect((await byAgent("PATCH", path, as, { email })).status).toBe(200);
    expect((await send("PATCH", path, as, { title: "CFO" })).status).toBe(200);
    expect(await source()).toEqual([[email, "agent", "given_by_agent"]]);
    expect((await send("PATCH", path, as, { email })).status).toBe(200);
    expect(await source()).toEqual([[email, "import", "imported"]]);
  });

  it("CR-243 is the agent's when it imported the person, and the member's when they did", async () => {
    const setUp = await contactSetUp({ team: "<html><body><p>No one here.</p></body></html>" });
    const as = member(setUp.workspaceId);
    const csv = (name: string) => ({
      source: "csv",
      csv: `Domain,Full name,Email\n${setUp.domain},${name} Lima,${name.toLowerCase()}@${setUp.domain}`,
      fileName: null,
    });
    expect((await byAgent("POST", "/v1/imports", as, csv("Ana"))).status).toBe(201);
    expect((await send("POST", "/v1/imports", as, csv("Bea"))).status).toBe(201);
    await researched(setUp, LITTLE_SAID);
    const { emails } = await peopleOf(setUp.workspaceId, setUp.companyId);
    expect(emails.map((row) => [row.address, row.source])).toEqual([
      [`ana@${setUp.domain}`, "agent"],
      [`bea@${setUp.domain}`, "import"],
    ]);
  });
});
