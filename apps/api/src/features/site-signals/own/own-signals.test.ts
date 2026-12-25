// CR-180: signals a workspace defines for its own product, through the API
// and research. Each case runs for two unlike products (a tool for
// developers, software for dentists) where the product matters. Fake values
// only: the fake web, local D1 and R2.
import {
  FIT_SIGNAL_POINTS,
  FIT_THRESHOLD_DEFAULT,
  OWN_SIGNAL_TERMS_MAX,
  OWN_SIGNALS_MAX,
  SITE_SIGNAL_BOOST_POINTS,
} from "@ce/core/constants";

import { describe, expect, it } from "vitest";
import {
  anglesOf,
  angleSetUp,
  researched,
  send,
  useContacts,
  useResearch,
  web,
} from "../../angles/fixtures/angles.ts";
import { fitRecordOf } from "../../fit/fixtures/fit.ts";
import { member, provisionedWorkspace } from "../../mailboxes/fixtures/mailboxes-api.ts";
import { CONTENT } from "../../personas/fixtures/personas.ts";
import { takeEmail, writeEmail } from "../../tasks/fixtures/first-emails.ts";
import {
  BASE,
  codeOf,
  define,
  DENTISTS,
  DEVELOPERS,
  listedIds,
  PRODUCTS,
  seenAt,
  siteWith,
  type Signal,
  withRules,
} from "./fixtures/own-signals.ts";

useResearch();
useContacts();

describe("defining own site signals", () => {
  it("CR-180 a workspace defines, changes, lists and removes signals; only what it looks for makes a new version", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const made = await define(as, {
      name: " Offers implants ",
      words: ["dental  implants", "Dental Implants"],
      addresses: ["https://www.Portal.example/"],
    });
    expect(made).toMatchObject({
      name: "Offers implants",
      words: ["Dental Implants"],
      addresses: ["portal.example"],
      inFirstEmails: false,
      version: 1,
    });
    const patch = async (change: Record<string, unknown>) => {
      const response = await send("PATCH", `${BASE}/${made.id}`, as, change);
      expect(response.status).toBe(200);
      return await response.json<Signal>();
    };
    expect(await patch({ name: "Implants", inFirstEmails: true })).toMatchObject({ version: 1 });
    expect(await patch({ words: ["dental implants"] })).toMatchObject({ version: 1 });
    expect(await patch({ words: ["implants"] })).toMatchObject({
      version: 2,
      addresses: ["portal.example"],
      inFirstEmails: true,
    });
    const listed = await (await send("GET", BASE, as)).json<{ items: Signal[] }>();
    expect(listed.items.map((each) => each.name)).toEqual(["Implants"]);
    expect((await send("POST", `${BASE}/${made.id}/archive`, as)).status).toBe(200);
    expect((await (await send("GET", BASE, as)).json<{ items: Signal[] }>()).items).toEqual([]);
    expect(await codeOf(await send("PATCH", `${BASE}/${made.id}`, as, { name: "x" }))).toEqual([
      404,
      "site_signal.not_found",
    ]);
  });

  it("CR-180 refuses a taken name, nothing or too much to look for, an address with a path, and one signal too many", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    await define(as, { name: "Signal 0", words: ["zero"] });
    const refused = async (input: Record<string, unknown>) =>
      await codeOf(await send("POST", BASE, as, { name: "Other", ...input }));
    expect(await refused({ name: "signal 0", words: ["ok"] })).toEqual([
      409,
      "site_signal.name_taken",
    ]);
    const invalid = [422, "site_signal.invalid_terms"];
    expect(await refused({})).toEqual(invalid);
    expect(await refused({ addresses: ["portal.example/login"] })).toEqual(invalid);
    const words = Array.from({ length: OWN_SIGNAL_TERMS_MAX }, (_, at) => `word ${String(at)}`);
    expect(await refused({ words, addresses: ["portal.example"] })).toEqual(invalid);
    expect((await send("POST", BASE, as, { name: "Short", words: ["x"] })).status).toBe(400);
    for (let at = 1; at < OWN_SIGNALS_MAX; at += 1)
      await define(as, { name: `Signal ${String(at)}`, words: ["ok"] });
    expect(await refused({ words: ["ok"] })).toEqual([422, "site_signal.too_many"]);
  });

  it("CR-180 one workspace never sees, changes or uses another's signals", async () => {
    const [one, other] = [await provisionedWorkspace(), await provisionedWorkspace()];
    const theirs = await define(member(other.workspaceId), DENTISTS.signal);
    const as = member(one.workspaceId);
    expect((await (await send("GET", BASE, as)).json<{ items: Signal[] }>()).items).toEqual([]);
    for (const [method, path, body] of [
      ["PATCH", `${BASE}/${theirs.id}`, { name: "Mine" }],
      ["POST", `${BASE}/${theirs.id}/archive`, undefined],
      ["POST", `${BASE}/${theirs.id}/check`, {}],
    ] as const)
      expect((await send(method, path, as, body)).status, path).toBe(404);
    const unknown = [422, "site_signal.unknown"];
    const persona = { ...CONTENT, siteSignals: { required: [theirs.id], why: null } };
    expect(await codeOf(await send("POST", "/v1/personas", as, persona))).toEqual(unknown);
    for (const field of ["signal", "withoutSignal"])
      expect(await codeOf(await send("GET", `/v1/companies?${field}=${theirs.id}`, as))).toEqual(
        unknown,
      );
  });
});

describe("own site signals in research", () => {
  it.each(PRODUCTS)(
    "CR-180 for $product: research finds the signal with no request of its own, the persona boosts it, and companies filter by it",
    async ({ signal: input, html, quote }) => {
      const before = await angleSetUp();
      const as = { ...member(before.workspaceId), userId: before.persona.actor };
      const signal = await define(as, input);
      const other = await define(as, { name: "Another", words: ["never there"] });
      const setUp = await withRules(before, as, { boosted: [signal.id] });
      siteWith(setUp.domain, html);
      await researched(setUp);
      expect(web.pathsAsked(setUp.domain)).toEqual(["/robots.txt", "/", "/careers", "/services"]);

      expect(await seenAt(setUp, signal.id)).toMatchObject({ status: "found", quote });
      expect(await seenAt(setUp, other.id)).toMatchObject({ status: "not_found", quote: null });
      const { row } = await fitRecordOf(setUp.workspaceId, setUp.companyId);
      expect(row).toMatchObject({
        status: "accepted",
        score: FIT_THRESHOLD_DEFAULT + FIT_SIGNAL_POINTS + SITE_SIGNAL_BOOST_POINTS,
      });
      expect(row?.reason).toContain(`for ${input.name}.`);
      expect(await listedIds(as, `?signal=${signal.id}`)).toEqual([setUp.companyId]);
      expect(await listedIds(as, `?withoutSignal=${signal.id}`)).toEqual([]);
      expect(await listedIds(as, `?withoutSignal=${other.id}`)).toEqual([setUp.companyId]);
      // Not turned on: the first email never hears of it.
      const { material } = (await takeEmail(as)).work;
      expect(material).toContain("InvoiceBot");
      expect(material).not.toContain(input.name);
      expect(material).not.toContain(quote);
    },
  );

  it("CR-180 a required signal not found, or a ruled out one found, turns the company away with its name", async () => {
    for (const [kind, reason] of [
      ["required", `"Has a public SDK" not seen on the 3 pages read, and the persona requires it.`],
      ["excluded", "Has a public SDK, which the persona rules out."],
    ] as const) {
      const before = await angleSetUp();
      const as = { ...member(before.workspaceId), userId: before.persona.actor };
      const signal = await define(as, DEVELOPERS.signal);
      const setUp = await withRules(before, as, { [kind]: [signal.id] });
      siteWith(setUp.domain, kind === "excluded" ? DEVELOPERS.html : "");
      await researched(setUp);
      const { row } = await fitRecordOf(setUp.workspaceId, setUp.companyId);
      expect(row).toMatchObject({ status: "rejected", rule: "signal", reason });
    }
  });

  it("CR-180 a first email may cite a found signal once a person turns that on, by its name and exact words", async () => {
    const setUp = await angleSetUp();
    await define(member(setUp.workspaceId), { ...DENTISTS.signal, inFirstEmails: true });
    siteWith(setUp.domain, DENTISTS.html);
    await researched(setUp);
    const as = { workspaceId: setUp.workspaceId, userId: setUp.persona.actor };
    expect((await writeEmail(as, setUp)).material).toContain(
      `(a signal we look for: "Offers implants"): Dental implants and whitening`,
    );
    expect((await anglesOf(setUp)).rows).toHaveLength(1);
  });

  it("CR-180 a persona in use keeps a signal from being removed", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const signal = await define(as, DEVELOPERS.signal);
    const made = await send("POST", "/v1/personas", as, {
      ...CONTENT,
      siteSignals: { required: [signal.id], why: null },
    });
    expect(made.status).toBe(201);
    const persona = await made.json<{ id: string; version: number }>();
    const archive = () => send("POST", `${BASE}/${signal.id}/archive`, as);
    expect(await codeOf(await archive())).toEqual([409, "site_signal.in_use"]);
    await send("PUT", `/v1/personas/${persona.id}`, as, {
      ...CONTENT,
      version: persona.version,
      siteSignals: { required: [], why: null },
    });
    expect((await archive()).status).toBe(200);
  });
});
