// CR-127: defining attributes over the API. Owners and Admins define them
// (key, title, what it means to the AI, the records they apply to, their
// type), change, archive and restore them; keys are lower snake_case and
// unique per kind of record; members read them. Fake values only.
import { describe, expect, it } from "vitest";
import {
  api,
  CURRENCY,
  json,
  useAttributes,
  workspaceWithCompany,
  type Attribute,
} from "./fixtures/attributes.ts";

useAttributes();

describe("attribute definitions", () => {
  it("CR-127 Owners and Admins define, change, archive and restore attributes; keys are unique per target", async () => {
    const { owner } = await workspaceWithCompany();
    const made = await json<Attribute>(await api("POST", "/v1/attributes", owner, CURRENCY), 201);
    expect(made).toMatchObject({ key: "price_quote_currency", choices: ["EUR", "USD", "GBP"] });
    expect((await api("POST", "/v1/attributes", owner, CURRENCY)).status).toBe(409);
    const sameKeyForContacts = { ...CURRENCY, appliesTo: "contact" };
    expect((await api("POST", "/v1/attributes", owner, sameKeyForContacts)).status).toBe(201);
    for (const bad of [
      { ...CURRENCY, key: "Quote Currency" },
      { ...CURRENCY, key: "quote-currency" },
      { ...CURRENCY, description: "" },
      { ...CURRENCY, valueType: "date" },
    ])
      expect((await api("POST", "/v1/attributes", owner, bad)).status, bad.key).toBe(400);
    const noChoices = { ...CURRENCY, key: "tier", choices: [] };
    expect((await api("POST", "/v1/attributes", owner, noChoices)).status).toBe(422);
    const textWithChoices = { ...CURRENCY, key: "notes_for_ai", valueType: "text" };
    expect((await api("POST", "/v1/attributes", owner, textWithChoices)).status).toBe(422);

    const changed = await json<Attribute>(
      await api("PATCH", `/v1/attributes/${made.id}`, owner, { choices: ["EUR", "USD"] }),
      200,
    );
    expect(changed.choices).toEqual(["EUR", "USD"]);
    const fixed = await api("PATCH", `/v1/attributes/${made.id}`, owner, { valueType: "text" });
    expect(fixed.status).toBe(400);

    await json(await api("POST", `/v1/attributes/${made.id}/archive`, owner), 200);
    const listed = await json<{ items: Attribute[] }>(
      await api("GET", "/v1/attributes?appliesTo=company", owner),
      200,
    );
    expect(listed.items).toEqual([]);
    const archived = await json<{ items: Attribute[] }>(
      await api("GET", "/v1/attributes?archived=true", owner),
      200,
    );
    expect(archived.items.map((each) => each.id)).toEqual([made.id]);
    const restored = await json<Attribute>(
      await api("POST", `/v1/attributes/${made.id}/restore`, owner),
      200,
    );
    expect(restored.archivedAt).toBeNull();
  });

  it("CR-127 a member reads attributes but may not define them", async () => {
    const { owner, member } = await workspaceWithCompany();
    await json(await api("POST", "/v1/attributes", owner, CURRENCY), 201);
    expect((await api("POST", "/v1/attributes", member, { ...CURRENCY, key: "x" })).status).toBe(
      403,
    );
    const listed = await json<{ items: Attribute[] }>(
      await api("GET", "/v1/attributes", member),
      200,
    );
    expect(listed.items.map((each) => each.key)).toEqual(["price_quote_currency"]);
  });
});
