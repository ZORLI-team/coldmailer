// CR-127: attribute values over the API. Members set values on companies
// and contacts, and their own as a member; another member's need
// `settings.update`. Each value is checked against its type. A company's
// account answers the values set on it and its people, and reply drafts
// read the company's, the contact's and the sender's. CR-128: a member value
// is set only on a member of the workspace. Fake values only.
import type { Id } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import {
  api,
  CURRENCY,
  directoryReads,
  db,
  json,
  MEMBER,
  OWNER,
  useAttributes,
  workspaceWithCompany,
  type Attribute,
  type Value,
} from "./fixtures/attributes.ts";
import { attributeSource } from "./source.ts";

useAttributes();

describe("attribute values", () => {
  it("CR-127 values are set per company, contact and member, checked against the type, and the account answers them", async () => {
    const { owner, member, companyId, contactId } = await workspaceWithCompany();
    const currency = await json<Attribute>(
      await api("POST", "/v1/attributes", owner, CURRENCY),
      201,
    );
    const champion = await json<Attribute>(
      await api("POST", "/v1/attributes", owner, {
        key: "is_budget_holder",
        title: "Holds the budget",
        description: "When yes, you may talk about price and terms directly.",
        appliesTo: "contact",
        valueType: "yes_no",
      }),
      201,
    );
    const calendar = await json<Attribute>(
      await api("POST", "/v1/attributes", owner, {
        key: "calendar_link",
        title: "Calendar link",
        description: "Offer this link when they want to meet.",
        appliesTo: "member",
        valueType: "text",
      }),
      201,
    );
    const companyPath = `/v1/attributes/values/company/${companyId}`;
    const set = await json<Value>(
      await api("PUT", `${companyPath}/${currency.id}`, member, { value: "EUR" }),
      200,
    );
    expect(set).toMatchObject({ key: "price_quote_currency", value: "EUR", setBy: MEMBER });
    expect(
      (await api("PUT", `${companyPath}/${currency.id}`, member, { value: "JPY" })).status,
    ).toBe(422);
    const wrongTarget = await api("PUT", `${companyPath}/${champion.id}`, member, { value: true });
    expect(wrongTarget.status).toBe(422);
    const contactPath = `/v1/attributes/values/contact/${contactId}/${champion.id}`;
    expect((await api("PUT", contactPath, member, { value: "yes" })).status).toBe(422);
    await json(await api("PUT", contactPath, member, { value: true }), 200);
    const unknown = `/v1/attributes/values/contact/ct_01JZZZZZZZZZZZZZZZZZZZZZZZ/${champion.id}`;
    expect((await api("PUT", unknown, member, { value: true })).status).toBe(404);

    const mine = await json<Value>(
      await api("PUT", `/v1/attributes/values/member/me/${calendar.id}`, member, {
        value: "https://cal.example/member",
      }),
      200,
    );
    expect(mine.value).toBe("https://cal.example/member");
    const own = await json<{ entityId: string; items: Value[] }>(
      await api("GET", "/v1/attributes/values/member/me", member),
      200,
    );
    expect(own).toMatchObject({ entityId: MEMBER, items: [{ key: "calendar_link" }] });

    const account = await json<{
      attributes: { company: Value[]; contacts: { contactId: string; values: Value[] }[] };
    }>(await api("GET", `/v1/companies/${companyId}/account`, member), 200);
    expect(account.attributes.company.map((each) => [each.key, each.value])).toEqual([
      ["price_quote_currency", "EUR"],
    ]);
    expect(account.attributes.contacts).toMatchObject([
      { contactId, values: [{ key: "is_budget_holder", value: true }] },
    ]);

    await json(await api("DELETE", `${companyPath}/${currency.id}`, member), 200);
    const cleared = await json<{ items: Value[] }>(await api("GET", companyPath, member), 200);
    expect(cleared.items).toMatchObject([{ key: "price_quote_currency", value: null }]);

    await json(await api("POST", `/v1/attributes/${currency.id}/archive`, owner), 200);
    expect(
      (await api("PUT", `${companyPath}/${currency.id}`, member, { value: "EUR" })).status,
    ).toBe(409);
  });

  it("CR-127 a member sets only their own member attributes; settings.update sets anyone's", async () => {
    const { owner, member } = await workspaceWithCompany();
    const calendar = await json<Attribute>(
      await api("POST", "/v1/attributes", owner, {
        key: "calendar_link",
        title: "Calendar link",
        description: "Offer this link when they want to meet.",
        appliesTo: "member",
        valueType: "text",
      }),
      201,
    );
    const owners = `/v1/attributes/values/member/${OWNER}/${calendar.id}`;
    const refused = await api("PUT", owners, member, { value: "https://cal.example/x" });
    expect(refused.status).toBe(403);
    expect(await refused.json()).toMatchObject({ error: { code: "attribute.member_not_you" } });
    expect((await api("DELETE", owners, member)).status).toBe(403);
    const members = `/v1/attributes/values/member/${MEMBER}/${calendar.id}`;
    await json(await api("PUT", members, owner, { value: "https://cal.example/member" }), 200);
    await json(await api("PUT", members, member, { value: "https://cal.example/mine" }), 200);
  });

  it("CR-128 a member value is set only on a member of the workspace; your own asks no one", async () => {
    const { owner, member } = await workspaceWithCompany();
    const calendar = await json<Attribute>(
      await api("POST", "/v1/attributes", owner, {
        key: "calendar_link",
        title: "Calendar link",
        description: "Offer this link when they want to meet.",
        appliesTo: "member",
        valueType: "text",
      }),
      201,
    );
    const stranger = `/v1/attributes/values/member/usr_not_a_member/${calendar.id}`;
    const refused = await api("PUT", stranger, owner, { value: "https://cal.example/x" });
    expect(refused.status).toBe(404);
    expect(await refused.json()).toMatchObject({
      error: { code: "attribute.member_not_found" },
    });
    expect((await api("GET", "/v1/attributes/values/member/usr_not_a_member", owner)).status).toBe(
      200,
    );
    const members = `/v1/attributes/values/member/${MEMBER}/${calendar.id}`;
    await json(await api("PUT", members, owner, { value: "https://cal.example/member" }), 200);
    const reads = directoryReads.count;
    await json(
      await api("PUT", `/v1/attributes/values/member/me/${calendar.id}`, member, {
        value: "https://cal.example/mine",
      }),
      200,
    );
    await json(await api("PUT", members, member, { value: "https://cal.example/again" }), 200);
    expect(directoryReads.count).toBe(reads);
  });

  it("CR-127 reply drafts read the company's, the contact's and the sender's values, not archived ones", async () => {
    const { workspaceId, owner, mailbox, companyId, contactId, sender } =
      await workspaceWithCompany();
    const define = async (body: Record<string, unknown>) =>
      json<Attribute>(await api("POST", "/v1/attributes", owner, body), 201);
    const currency = await define(CURRENCY);
    const length = await define({
      key: "preferred_meeting_length_minutes",
      title: "Meeting length",
      description: "Propose meetings of this many minutes.",
      appliesTo: "contact",
      valueType: "number",
    });
    const calendar = await define({
      key: "calendar_link",
      title: "Calendar link",
      description: "Offer this link when they want to meet.",
      appliesTo: "member",
      valueType: "text",
    });
    const unused = await define({ ...CURRENCY, key: "old_currency" });
    const values = "/v1/attributes/values";
    await json(
      await api("PUT", `${values}/company/${companyId}/${currency.id}`, owner, { value: "EUR" }),
      200,
    );
    await json(
      await api("PUT", `${values}/company/${companyId}/${unused.id}`, owner, { value: "USD" }),
      200,
    );
    await json(await api("POST", `/v1/attributes/${unused.id}/archive`, owner), 200);
    await json(
      await api("PUT", `${values}/contact/${contactId}/${length.id}`, owner, { value: 30 }),
      200,
    );
    await json(
      await api("PUT", `${values}/member/${sender}/${calendar.id}`, owner, {
        value: "https://cal.example/sam",
      }),
      200,
    );
    const layer = await attributeSource({
      repository: db().forWorkspace(workspaceId),
      workspaceId,
      mailboxId: mailbox.mailboxId,
      threadId: "thr_none",
      contactId: contactId as Id<"ct">,
      companyId: companyId as Id<"co">,
      prospectAddress: "raj@example.com",
      questions: [],
    });
    expect(layer).toEqual({
      company: [
        {
          key: "price_quote_currency",
          title: "Quote currency",
          description: CURRENCY.description,
          value: "EUR",
        },
      ],
      contact: [
        {
          key: "preferred_meeting_length_minutes",
          title: "Meeting length",
          description: "Propose meetings of this many minutes.",
          value: "30",
        },
      ],
      sender: [
        {
          key: "calendar_link",
          title: "Calendar link",
          description: "Offer this link when they want to meet.",
          value: "https://cal.example/sam",
        },
      ],
    });
  });
});
