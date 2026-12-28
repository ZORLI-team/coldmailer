// CR-249: how a company writes its addresses is learned only from addresses
// somebody saw, so a guess never makes the next guess count as valid.
import { newId } from "@ce/core/ids";
import { createLogger } from "@ce/core/logger";
import { contactEmails, eq } from "@ce/db";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { createEventRuntime } from "../../../events/runtime.ts";
import { AGENT_WRITER, WRITTEN_BY_HEADER } from "../../approval/written.ts";
import { call } from "../../mailboxes/fixtures/mailboxes-api.ts";
import { suppressAddress } from "../../suppression/index.ts";
import {
  clock,
  contactSetUp,
  db,
  knownPerson,
  LITTLE_SAID,
  member,
  peopleOf,
  researched,
  useContacts,
  useResearch,
  web,
  type ContactSetUp,
} from "../fixtures/contacts.ts";

useResearch();
useContacts();

const page = (body: string) => `<html><body>${body}</body></html>`;
const card = (name: string, title: string) => `<h3>${name}</h3><p>${title}</p>`;
const SEEN = `${card("Priya Shah", "Founder")}<a href="mailto:priya.shah@DOMAIN">Mail</a>`;
const TOM = card("Tom Becker", "Operations Director");
const LENA = card("Lena Fischer", "Finance Manager");
const filler = `<p>${"A digital agency that keeps brands on monthly retainers. ".repeat(12)}</p>`;
const A_WHILE = 60 * 24 * 60 * 60 * 1000;

async function verdicts(setUp: ContactSetUp) {
  await researched(setUp, LITTLE_SAID);
  const { emails } = await peopleOf(setUp.workspaceId, setUp.companyId);
  return Object.fromEntries(
    emails.map((row) => [row.address.slice(0, row.address.indexOf("@")), row.reason]),
  );
}

/** The team page as it reads later, once the saved copy is too old. */
function later(setUp: ContactSetUp, team: string): void {
  web.site(setUp.domain, {
    pages: {
      "/": page(`<a href="/team">Team</a>${filler}`),
      "/team": page(team.replaceAll("DOMAIN", setUp.domain) + filler),
    },
  });
  clock.advance(A_WHILE);
}

describe("addresses that say how a company writes them", () => {
  it("CR-249 a guess does not back the next guess, and one more address seen does", async () => {
    const setUp = await contactSetUp({ team: page(SEEN + TOM) });
    expect(await verdicts(setUp)).toEqual({
      "priya.shah": "seen_on_page",
      "tom.becker": "pattern_weak",
    });
    later(setUp, SEEN + TOM + LENA);
    expect(await verdicts(setUp)).toMatchObject({
      "tom.becker": "pattern_weak",
      "lena.fischer": "pattern_weak",
    });
  });

  it("CR-249 a guess counts as valid once a second address is seen, without waiting for its next check", async () => {
    const setUp = await contactSetUp({ team: page(SEEN + TOM) });
    await verdicts(setUp);
    await knownPerson(setUp.workspaceId, setUp.companyId, {
      name: "Ana Lima",
      email: `ana.lima@${setUp.domain}`,
    });
    expect((await verdicts(setUp))["tom.becker"]).toBe("pattern_match");
  });

  it("CR-249 an address an agent gave does not back a guess", async () => {
    const setUp = await contactSetUp({ team: page(SEEN + TOM) });
    const given = await call("/v1/imports", member(setUp.workspaceId), {
      method: "POST",
      headers: { "Content-Type": "application/json", [WRITTEN_BY_HEADER]: AGENT_WRITER },
      body: JSON.stringify({
        source: "csv",
        csv: `Domain,Full name,Email\n${setUp.domain},Ana Lima,ana.lima@${setUp.domain}`,
        fileName: null,
      }),
    });
    expect(given.status).toBe(201);
    // First with no check of its own yet, then with one.
    expect((await verdicts(setUp))["tom.becker"]).toBe("pattern_weak");
    expect(await verdicts(setUp)).toMatchObject({
      "ana.lima": "given_by_agent",
      "tom.becker": "pattern_weak",
    });
  });

  it("CR-249 a guess that bounced makes the others at the company risky", async () => {
    const setUp = await contactSetUp();
    expect((await verdicts(setUp))["james.okafor"]).toBe("pattern_match");
    await suppressAddress(
      {
        runtime: createEventRuntime(env),
        logger: createLogger({ correlationId: "cor_test", sink: () => undefined }),
      },
      {
        workspaceId: setUp.workspaceId,
        address: `james.okafor@${setUp.domain}`,
        reason: "bounced",
        contactId: null,
        unsubscribe: null,
        actor: null,
        correlationId: newId("cor"),
      },
    );
    await verdicts(setUp);
    const rows = await db()
      .forWorkspace(setUp.workspaceId)
      .select(contactEmails, { where: eq(contactEmails.source, "pattern") });
    expect(rows.map((row) => row.status)).toEqual(["risky"]);
  });

  it("CR-249 nobody's address is guessed when their name has a small word inside", async () => {
    const team = `${SEEN}${TOM}<a href="mailto:tom.becker@DOMAIN">Mail</a>${card("Ludwig van der Berg", "Finance Manager")}`;
    const setUp = await contactSetUp({ team: page(team) });
    await verdicts(setUp);
    const { people } = await peopleOf(setUp.workspaceId, setUp.companyId);
    expect(people.find(({ name }) => name === "Ludwig van der Berg")).toMatchObject({
      email: null,
      title: "Finance Manager",
    });
  });
});
