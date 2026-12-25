/**
 * A company with a busy timeline (CR-131, CR-133): mail both ways, a kept
 * and a dismissed suggestion, a note and its edit, and an attribute set, as
 * the timeline tests build it. Fake values only.
 */
import { companies, eq } from "@ce/db";
import { expect } from "vitest";
import type { TimelineEntry } from "../timeline.ts";
import {
  api,
  connectedSmtp,
  db,
  provisionedWorkspace,
  replyFrom,
  settle,
  suggestFrom,
  writeTo,
} from "./accounts.ts";

export const OWNER = "usr_owner";

export interface Page {
  items: (TimelineEntry & { key: string; at: number; type: string })[];
  next: string | null;
}

export async function json<T>(response: Response, status: number): Promise<T> {
  expect(response.status, await response.clone().text()).toBe(status);
  return await response.json<T>();
}

/** A company with mail both ways, kept and dismissed suggestions, a note and its edit. */
export async function busyAccount() {
  const { workspaceId } = await provisionedWorkspace();
  const mailbox = await connectedSmtp(workspaceId);
  const domain = `acme-${crypto.randomUUID().slice(0, 8)}.example`;
  const raj = { name: "Raj Patel", address: `raj@${domain}` };
  const ana = { name: "Ana Lee", address: `ana@${domain}` };
  const body =
    "Hi Raj,\n\nThe Team plan is $49 per user per month. As agreed, the usual discount applies to your first order. Setup is on us.";
  const sent = await writeTo(mailbox, raj, body);
  await suggestFrom(mailbox, sent, body, [
    { kind: "discount", text: "the usual discount applies to your first order", value: null },
    { kind: "promise", text: "Setup is on us", value: null },
  ]);
  await replyFrom(mailbox, sent, raj, "Looks fair. Copying Ana, who decides.", [ana]);
  await settle(workspaceId);
  const owner = { workspaceId, userId: OWNER };
  const [firm] = await db()
    .forWorkspace(workspaceId)
    .select(companies, { where: eq(companies.domain, domain) });
  const path = `/v1/companies/${firm?.id ?? ""}`;
  const account = await json<{ suggestions: { id: string; text: string }[] }>(
    await api("GET", `${path}/account`, owner),
    200,
  );
  const [first, second] = account.suggestions;
  await json(
    await api("POST", `${path}/account/suggestions/${first?.id ?? ""}/confirm`, owner, {}),
    200,
  );
  await json(
    await api("POST", `${path}/account/suggestions/${second?.id ?? ""}/dismiss`, owner),
    200,
  );
  const note = await json<{ id: string }>(
    await api("POST", `${path}/account/notes`, owner, { text: "Ana signs off on tools." }),
    201,
  );
  await json(
    await api("PATCH", `${path}/account/notes/${note.id}`, owner, {
      text: "Ana signs off on tools; Raj owns the budget.",
    }),
    200,
  );
  const attribute = await json<{ id: string }>(
    await api("POST", "/v1/attributes", owner, {
      key: "price_quote_currency",
      title: "Quote currency",
      description: "The currency to quote prices in.",
      appliesTo: "company",
      valueType: "text",
    }),
    201,
  );
  await json(
    await api("PUT", `/v1/attributes/values/company/${firm?.id ?? ""}/${attribute.id}`, owner, {
      value: "USD",
    }),
    200,
  );
  return {
    workspaceId,
    mailbox,
    companyId: firm?.id ?? "",
    path,
    owner,
    sent,
    raj,
    attributeId: attribute.id,
  };
}
