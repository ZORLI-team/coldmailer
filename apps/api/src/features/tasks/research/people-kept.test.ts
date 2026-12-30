// CR-257: people an agent names are kept whatever their address, or without
// one, in any script, after those the company's own pages show at work; who
// is not saved is listed with why.
import { MAX_CONTACTS_PER_COMPANY } from "@ce/core/constants";
import { attributeValues, contactEmails, contacts, eq } from "@ce/db";
import { expect, it } from "vitest";
import { dns, knownPerson } from "../../contacts/fixtures/contacts.ts";
import { CONTENT as OFFER } from "../../offers/fixtures/offers.ts";
import { emailTasks } from "../fixtures/first-emails.ts";
import { takeWork } from "../fixtures/replies.ts";
import {
  answers,
  ASKING,
  research,
  settle,
  study,
  useResearchTasks,
  type Study,
} from "../fixtures/research.ts";
import { answerOf, db, publish, send, type As } from "../fixtures/tasks-api.ts";

useResearchTasks();

const NOBODY = { values: [], why: null };
const AUTHOR = { ...ASKING, titles: NOBODY, seniority: NOBODY, untitled: true };

interface Named {
  readonly name: string;
  readonly title?: string;
  readonly address?: string;
}

const mentions = async (person: As) =>
  (
    await answerOf<{ id: string }>(
      send("POST", "/v1/offers", person, { ...OFFER, goal: "mention" }),
      201,
    )
  ).id;

/** The company researched, its agent naming `named` on one blog page. */
async function naming(
  named: readonly Named[],
  { persona = AUTHOR, before }: { persona?: object; before?: (each: Study) => Promise<void> } = {},
) {
  const each = await study({ ...persona }, mentions);
  await before?.(each);
  await research(each);
  const { worker, task } = await takeWork(each.person);
  const page = `https://${each.domain}/blog/best-invoicing-tools`;
  publish(page, named.map(({ name, address = "" }) => `<p>By ${name}. ${address}</p>`).join(""));
  const people = named.map((person) => ({ ...person, page, keep_article_url: page }));
  const sent = await worker.result(task, [...answers(each), { name: "people", value: people }]);
  expect(sent.code, JSON.stringify(sent.fields)).toBe("task.accepted");
  await settle(each);
  const repository = db().forWorkspace(each.workspaceId);
  const kept = await repository.select(contacts, { where: eq(contacts.companyId, each.companyId) });
  const { peopleNotSaved } = await answerOf<{ peopleNotSaved: unknown[] }>(
    send("GET", `/v1/companies/${each.companyId}`, each.person),
  );
  return { each, page, repository, kept, peopleNotSaved };
}

it("CR-257 an author whose article shows no address is kept, with the article", async () => {
  const { each, page, repository, kept, peopleNotSaved } = await naming([
    { name: "Dana Whitfield" },
  ]);
  expect(kept).toMatchObject([{ name: "Dana Whitfield", email: null, foundOn: page }]);
  expect(await repository.select(attributeValues)).toMatchObject([
    { entityId: kept[0]?.id, value: page },
  ]);
  expect(await emailTasks(each)).toHaveLength(1);
  expect(peopleNotSaved).toEqual([]);
});

it("CR-257 an address elsewhere is kept as given by an agent, so no email goes out unread", async () => {
  const freeMail = "dana.whitfield@gmail.com";
  for (const domain of ["gmail.com", "tombecker.example"])
    dns.set(domain, "MX", ["10 mx.example."]);
  const { repository, kept } = await naming([
    { name: "Dana Whitfield", address: freeMail },
    { name: "Tom Becker", address: "tom@tombecker.example" },
  ]);
  expect(kept.map(({ email }) => email).toSorted()).toEqual([freeMail, "tom@tombecker.example"]);
  const rows = await repository.select(contactEmails);
  expect(rows.map(({ source }) => source)).toEqual(["agent", "agent"]);
  // Free mail still waits for the workspace to allow it.
  expect(rows.find(({ address }) => address === freeMail)?.checks.freeMail).toBe(true);
});

it("CR-257 a name in any script is kept, and greeted as it is written", async () => {
  const { kept, peopleNotSaved } = await naming([
    { name: "山田太郎" },
    { name: "Анна Петрова" },
    { name: "محمد علي" },
  ]);
  const first = new Map(kept.map(({ name, firstName }) => [name, firstName]));
  expect(first).toEqual(
    new Map([
      ["山田太郎", "山田太郎"],
      ["Анна Петрова", "Анна"],
      ["محمد علي", "محمد"],
    ]),
  );
  expect(peopleNotSaved).toEqual([]);
});

it("CR-257 people the company's own pages show at work keep their places; the others are listed", async () => {
  const guests = ["Dana Whitfield", "Tom Becker", "Lena Fischer"].map((name) => ({ name }));
  const { kept, page, peopleNotSaved } = await naming(guests, {
    before: async (each) => {
      for (let at = 1; at < MAX_CONTACTS_PER_COMPANY; at += 1)
        await knownPerson(each.workspaceId, each.companyId, {
          name: `Colleague ${String(at)}`,
          email: null,
          title: "Editor",
        });
    },
  });
  expect(kept).toHaveLength(MAX_CONTACTS_PER_COMPANY);
  expect(kept.map(({ name }) => name)).toContain("Dana Whitfield");
  expect(peopleNotSaved).toEqual(
    ["Tom Becker", "Lena Fischer"].map((name) => ({
      ...{ name, title: null, page },
      reason: "company_full",
    })),
  );
});

it("CR-257 an address another person has is not given twice, and says so", async () => {
  const address = "dana@whitfield.example";
  const { kept, peopleNotSaved } = await naming([{ name: "Dana Whitfield", address }], {
    before: async (each) => {
      await knownPerson(each.workspaceId, each.companyId, {
        ...{ name: "D. W.", email: address, title: "Editor" },
      });
    },
  });
  expect(kept).toHaveLength(1);
  expect(peopleNotSaved).toMatchObject([{ name: "Dana Whitfield", reason: "address_in_use" }]);
});
