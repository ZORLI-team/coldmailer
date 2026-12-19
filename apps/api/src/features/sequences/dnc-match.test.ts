// CR-139 (AC-F042-3): a listed domain covers its subdomains, and a person is
// checked by their address, their company domain and their company record.
import { newId } from "@ce/core/ids";
import { companies, dncDomains } from "@ce/db";
import { describe, expect, it } from "vitest";
import { db } from "../mailboxes/fixtures/mailboxes-api.ts";
import { dncCovered, domainAndParents, personOnDoNotContact } from "./dnc-match.ts";
import { provisionedWorkspace, useSend } from "./fixtures/sequences.ts";

useSend();

async function listed(domain: string) {
  const { workspaceId } = await provisionedWorkspace();
  const database = db();
  const workspace = database.forWorkspace(workspaceId);
  await database.batch([
    workspace.insert(dncDomains, { domain, source: "csv", addedBy: "usr_owner" }),
  ]);
  return { database, workspace };
}

describe("do-not-contact matching", () => {
  it("CR-139 names a domain and each parent with two labels or more", () => {
    expect(domainAndParents("Mail.EU.Acme.example")).toEqual([
      "mail.eu.acme.example",
      "eu.acme.example",
      "acme.example",
    ]);
    expect(domainAndParents("acme.example")).toEqual(["acme.example"]);
  });

  it("CR-139 a listed domain covers its subdomains, not other domains that end alike", async () => {
    const { workspace } = await listed("acme.example");
    expect(
      await dncCovered(workspace, ["eu.acme.example", "ACME.example", "notacme.example"]),
    ).toEqual(new Set(["eu.acme.example", "acme.example"]));
  });

  it("CR-139 someone at a listed company who mails from another domain is still covered", async () => {
    const { database, workspace } = await listed("acme.example");
    const companyId = newId("co");
    await database.batch([
      workspace.insert(companies, {
        id: companyId,
        domain: "acme.example",
        status: "active",
        source: "csv",
        addedBy: "usr_owner",
      }),
    ]);
    const person = { address: "lena@gmail.example", companyDomain: null };
    expect(await personOnDoNotContact(workspace, { ...person, companyId })).toBe(true);
    expect(await personOnDoNotContact(workspace, { ...person, companyId: null })).toBe(false);
  });
});
