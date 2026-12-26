// CR-230: searching people by a part of their name, address or company, with
// the search index and, for a text that many rows have, without it.
import { SEARCH_INDEX_MATCHES_MAX } from "@ce/core/constants";
import { newId, type Id } from "@ce/core/ids";
import { companies, contacts, eq } from "@ce/db";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import {
  companyIn,
  db,
  member,
  provisionedWorkspace,
  send,
  useReview,
} from "../campaigns/fixtures/campaigns.ts";
import type { PersonPlace } from "./people.ts";

useReview();

const COMMON = "Wrenfield";

async function setUp() {
  const { workspaceId } = await provisionedWorkspace();
  const workspace = db().forWorkspace(workspaceId);
  const person = async (company: string, name: string) => {
    const companyId = await companyIn(workspaceId);
    await workspace.update(companies, { name: company }, eq(companies.id, companyId));
    const id = newId("ct");
    await workspace.insert(contacts, {
      id,
      companyId,
      email: `${id.toLowerCase()}@${name.toLowerCase()}.example`,
      name,
      firstName: name,
      title: null,
      timeZone: null,
      status: "new",
      importId: null,
      addedBy: "test",
    });
    return id;
  };
  const as = member(workspaceId);
  const found = async (text: string): Promise<string[]> => {
    const path = `/v1/places?q=${encodeURIComponent(text)}`;
    const response = await send("GET", path, as);
    expect(response.status, path).toBe(200);
    return (await response.json<{ items: PersonPlace[] }>()).items.map(({ id }) => id);
  };
  return { workspace, person, found };
}

/** More rows with the text than the index is asked for, all in another workspace. */
async function fillIndex(workspaceId: Id<"ws">) {
  await env.DB.prepare(
    `insert into companies (workspace_id, created_at, updated_at, id, name, domain, status, source, added_by)
     with recursive n(i) as (select 0 union all select i + 1 from n where i < ?)
     select ?, 1, 1, 'co_' || printf('%026d', i), ?, 'c' || i || '.example', 'new', 'csv', 'test' from n`,
  )
    .bind(SEARCH_INDEX_MATCHES_MAX, workspaceId, COMMON)
    .run();
}

describe("searching people (CR-230)", () => {
  it("CR-230 finds by name, address and company, and answers the same for a common text", async () => {
    const { workspace, person, found } = await setUp();
    const byCompany = await person(`${COMMON} Dental`, "Ana");
    const byName = await person("Birch", COMMON);
    const neither = await person("Cedar", "Omar");
    const both = [byName, byCompany];
    expect(await found(COMMON.toLowerCase())).toEqual(both);
    expect(await found("field dent")).toEqual([byCompany]);
    expect(await found(neither)).toEqual([neither]);
    expect(await found("om")).toEqual([neither]);
    // Two letters: within a word, in a company, at the end of an address, and nowhere.
    // Each has one that no id has, since the addresses are made of ids.
    expect(await found("EL")).toEqual(both);
    expect(await found("ir")).toEqual([byName]);
    expect(await found("le")).toEqual([neither, byName, byCompany]);
    expect(await found("%_")).toEqual([]);
    expect(await found("uq")).toEqual([]);
    expect(await found("nobody here")).toEqual([]);

    await fillIndex(newId("ws"));
    expect(await found(COMMON)).toEqual(both);
    // A common part of a rare text does not lose it.
    expect(await found(`${COMMON} dental`)).toEqual([byCompany]);

    await workspace.update(contacts, { name: "Zoe", email: null }, eq(contacts.id, byName));
    expect(await found(COMMON)).toEqual([byCompany]);
    await workspace.delete(contacts, eq(contacts.id, byCompany));
    expect(await found(COMMON)).toEqual([]);
  });
});
