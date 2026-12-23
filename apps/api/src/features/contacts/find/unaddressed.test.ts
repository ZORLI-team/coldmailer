// CR-172: people a company's pages name without an address are kept, a shared
// inbox is only offered, and nobody is added twice or brought back.
import { MAX_CONTACTS_PER_COMPANY } from "@ce/core/constants";
import { newId } from "@ce/core/ids";
import { createLogger } from "@ce/core/logger";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { createEventRuntime } from "../../../events/runtime.ts";
import { suppressAddress } from "../../suppression/index.ts";
import {
  clock,
  contactSetUp,
  extraction,
  knownPerson,
  member,
  peopleOf,
  researched,
  send,
  server,
  useContacts,
  useResearch,
  web,
  type ContactSetUp,
} from "../fixtures/contacts.ts";

useResearch();
useContacts();

const page = (body: string) => `<html><body>${body}</body></html>`;
const FOUNDER = "<h3>Priya Shah</h3><p>Founder</p>";
const filler = `<p>${"A digital agency that keeps brands on monthly retainers. ".repeat(12)}</p>`;

async function run(setUp: ContactSetUp) {
  server.reply({ content: extraction({ evidence: [] }) });
  await researched(setUp);
  return await peopleOf(setUp.workspaceId, setUp.companyId);
}

describe("people named without an address", () => {
  it("CR-172 a founder the team page names without an address is saved with their title and page, and the shared inbox is only offered", async () => {
    const setUp = await contactSetUp({ team: page(FOUNDER) });
    const { people, emails } = await run(setUp);
    expect(people).toEqual([
      expect.objectContaining({
        name: "Priya Shah",
        title: "Founder",
        email: null,
        foundOn: `https://${setUp.domain}/team`,
        sharedAddress: `hello@${setUp.domain}`,
      }),
    ]);
    expect(emails).toEqual([]);
  });

  it("CR-172 a shared inbox the page's own data gives a person is not made theirs", async () => {
    const data = `<script type="application/ld+json">{"@type":"Person","name":"Priya Shah",
"jobTitle":"Founder","email":"info@DOMAIN"}</script>`;
    const setUp = await contactSetUp({ team: page(data) });
    const { people, emails } = await run(setUp);
    expect(people.map((person) => [person.name, person.email])).toEqual([["Priya Shah", null]]);
    expect(emails).toEqual([]);
  });

  it("CR-172 researching again adds nobody twice, and gives them the address the page shows by then", async () => {
    const setUp = await contactSetUp({ team: page(FOUNDER) });
    await run(setUp);
    expect((await run(setUp)).people).toHaveLength(1);
    web.site(setUp.domain, {
      pages: {
        "/": page(`<a href="/team">Team</a>${filler}`),
        "/team": page(`${FOUNDER}<a href="mailto:priya@${setUp.domain}">Mail</a>${filler}`),
      },
    });
    clock.advance(60 * 24 * 60 * 60 * 1000);
    const { people } = await run(setUp);
    expect(people.map((person) => [person.name, person.email, person.sharedAddress])).toEqual([
      ["Priya Shah", `priya@${setUp.domain}`, null],
    ]);
  });

  it("CR-172 MAX_CONTACTS_PER_COMPANY holds for people without an address", async () => {
    const names = ["Priya Shah", "Tom Becker", "Lena Fischer", "James Okafor"];
    const team = page(names.map((name) => `<h3>${name}</h3><p>Founder</p>`).join(""));
    const setUp = await contactSetUp({ team });
    await run(setUp);
    expect((await run(setUp)).people).toHaveLength(MAX_CONTACTS_PER_COMPANY);
  });

  it("CR-172 someone who opted out, or is known by their address alone, is not added by name", async () => {
    const setUp = await contactSetUp({
      team: page(`${FOUNDER}<h3>Tom Becker</h3><p>Operations Director</p>`),
    });
    await knownPerson(setUp.workspaceId, setUp.companyId, {
      name: null,
      email: `tom.becker@${setUp.domain}`,
    });
    await suppressAddress(
      {
        runtime: createEventRuntime(env),
        logger: createLogger({ correlationId: "cor_test", sink: () => undefined }),
      },
      {
        workspaceId: setUp.workspaceId,
        address: `priya.shah@${setUp.domain}`,
        reason: "unsubscribed",
        contactId: null,
        unsubscribe: null,
        actor: null,
        correlationId: newId("cor"),
      },
    );
    expect((await run(setUp)).people.map((person) => person.name)).toEqual([null]);
  });

  it("CR-172 the company answers who needs an address, and an address given to them is checked and kept", async () => {
    const setUp = await contactSetUp({ team: page(FOUNDER) });
    const [person] = (await run(setUp)).people;
    const as = member(setUp.workspaceId);
    const company = () => send("GET", `/v1/companies/${setUp.companyId}`, as);
    const shared = `hello@${setUp.domain}`;
    expect(await (await company()).json()).toMatchObject({
      people: [{ email: null, foundOn: `https://${setUp.domain}/team`, sharedAddress: shared }],
    });
    const saved = await send("PATCH", `/v1/contacts/${person?.id ?? ""}`, as, { email: shared });
    expect(await saved.json()).toMatchObject({ email: { address: shared, source: "import" } });
    expect(await (await company()).json()).toMatchObject({
      people: [{ email: shared, sharedAddress: null }],
    });
  });
});
