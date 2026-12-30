// CR-258: someone known by their own page on a site many share, such as a
// YouTube channel, is a record of their own: imported, researched from that
// page alone, written to at an address elsewhere, and left alone by itself.
import { companies, contacts, eq } from "@ce/db";
import { expect, it } from "vitest";
import { dns } from "../../contacts/fixtures/contacts.ts";
import { created } from "../../personas/fixtures/personas.ts";
import { web } from "../../../workflows/research/fixtures/research.ts";
import type { Id } from "@ce/core/ids";
import { offerIn } from "../../angles/fixtures/angles.ts";
import { takeWork } from "../fixtures/replies.ts";
import { ASKING, research, settle, useResearchTasks } from "../fixtures/research.ts";
import {
  answerOf,
  db,
  member,
  provisionedWorkspace,
  publish,
  send,
} from "../fixtures/tasks-api.ts";

useResearchTasks();

const NOBODY = { values: [], why: null };
const CREATOR = {
  ...{ ...ASKING, titles: NOBODY, seniority: NOBODY, untitled: true },
  ...{ mustHaves: NOBODY, disqualifiers: NOBODY },
  companies: { ...ASKING.companies, industries: [] },
};
const text = "Weekly videos about running a small studio, for people who bill by the month. ";
const page = (body: string) =>
  `<html><head><title>Channel</title></head><body><p>${text.repeat(12)}</p>${body}</body></html>`;

async function importing(domains: string) {
  const { workspaceId } = await provisionedWorkspace();
  const person = member(workspaceId);
  const added = await answerOf<{ companiesAdded: number }>(
    send("POST", "/v1/imports", person, { source: "domains", domains }),
    201,
  );
  const rows = await db().forWorkspace(workspaceId).select(companies);
  return { workspaceId, person, added: added.companiesAdded, rows };
}

const names = (rows: readonly { domain: string }[]) => rows.map(({ domain }) => domain).toSorted();

it("CR-258 two channels are two companies, and the same one twice is one", async () => {
  const { added, rows } = await importing(
    "https://www.youtube.com/@Studio/videos\nyoutube.com/@other\nyoutube.com/@studio",
  );
  expect(added).toBe(2);
  expect(names(rows)).toEqual(["youtube.com/@other", "youtube.com/@studio"]);
});

it("CR-258 only their own page is read, and their address may be anywhere", async () => {
  dns.set("gmail.com", "MX", ["10 mx.example."]);
  const { workspaceId, person, rows } = await importing("youtube.com/@studio");
  const { id, version } = await created(person, { ...CREATOR, offerId: await offerIn(person) });
  const links = `<a href="/@studio/about">About</a><a href="/about">YouTube</a><a href="/@other">O</a>`;
  web.site("youtube.com", {
    pages: { "/@studio": page(links), "/@studio/about": page("Dana Whitfield, dana@gmail.com") },
  });
  const companyId = (rows[0]?.id ?? "") as Id<"co">;
  const each = { workspaceId, person, companyId, domain: "youtube.com/@studio" };
  await research({ ...each, personaId: id as Id<"prs">, personaVersion: version });
  const read = web.requested.map(({ url }) => new URL(url).pathname);
  expect([...new Set(read)].toSorted()).toEqual(["/@studio", "/@studio/about", "/robots.txt"]);
  const { worker, task } = await takeWork(person);
  const about = "https://youtube.com/@studio/about";
  publish(about, page("Dana Whitfield, dana@gmail.com"));
  const outcome = await worker.result(task, [
    { name: "summary", value: "A channel about running a small studio." },
    { name: "people", value: [{ name: "Dana Whitfield", page: about, address: "dana@gmail.com" }] },
  ]);
  expect(outcome.code, JSON.stringify(outcome.fields)).toBe("task.accepted");
  await settle(each);
  const kept = await db()
    .forWorkspace(workspaceId)
    .select(contacts, { where: eq(contacts.companyId, companyId) });
  expect(kept).toMatchObject([{ name: "Dana Whitfield", email: "dana@gmail.com" }]);
});

it("CR-258 one channel is left alone by itself, and the whole site covers them all", async () => {
  const { person } = await importing("youtube.com/@studio\nyoutube.com/@other");
  const stages = async () => {
    const { items } = await answerOf<{ items: { domain: string; place: { stage: string } }[] }>(
      send("GET", "/v1/companies", person),
    );
    return Object.fromEntries(items.map(({ domain, place }) => [domain, place.stage]));
  };
  const block = (csv: string) =>
    answerOf(send("POST", "/v1/campaigns/do-not-contact/import", person, { csv, source: "csv" }));
  await block("youtube.com/@studio");
  expect(await stages()).toMatchObject({
    "youtube.com/@studio": "do_not_contact",
    "youtube.com/@other": "not_started",
  });
  await answerOf(
    send(
      "DELETE",
      `/v1/campaigns/do-not-contact/${encodeURIComponent("youtube.com/@studio")}`,
      person,
    ),
  );
  expect((await stages())["youtube.com/@studio"]).toBe("not_started");
  await block("youtube.com");
  expect(new Set(Object.values(await stages()))).toEqual(new Set(["do_not_contact"]));
});
