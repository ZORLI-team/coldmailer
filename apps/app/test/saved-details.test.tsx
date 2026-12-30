// CR-261: an import's columns can feed the workspace's own attributes, what
// does not fit is said by name, and the companies and people lists can be
// kept to a saved detail by its type.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { companyRoutes, CSV, LIST, preview, PREVIEW, RUN } from "./fixtures/companies.ts";
import { API, installNetwork, json } from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

for (const name of ["setPointerCapture", "releasePointerCapture", "hasPointerCapture"] as const)
  if (!(name in Element.prototype))
    Object.defineProperty(Element.prototype, name, { value: () => false });
if (!("scrollIntoView" in Element.prototype))
  Object.defineProperty(Element.prototype, "scrollIntoView", { value: () => undefined });

const FOLLOWERS = "atr_01JD0000000000000000000001";
const TIER = "atr_01JD0000000000000000000002";
const TOPIC = "atr_01JD0000000000000000000003";
const PEOPLE = `GET ${API}/v1/places`;

const attribute = (id: string, title: string, appliesTo: string, valueType: string) => ({
  id,
  key: title.toLowerCase(),
  title,
  description: "What it means.",
  appliesTo,
  valueType,
  choices: valueType === "choice" ? ["Gold", "Silver"] : null,
  archivedAt: null,
});
const ATTRIBUTES = {
  [`GET ${API}/v1/attributes`]: () =>
    json(200, {
      items: [
        attribute(FOLLOWERS, "Followers", "company", "number"),
        attribute(TIER, "Tier", "company", "choice"),
        attribute(TOPIC, "Topic", "contact", "text"),
      ],
    }),
};

async function pick(label: string, option: string) {
  await userEvent.click(await screen.findByRole("combobox", { name: label }));
  await userEvent.click(await screen.findByRole("option", { name: option }));
}

beforeEach(() => {
  resetSdk();
});

describe("saved details (CR-261)", () => {
  it("CR-261 an import shows the attributes its columns feed, and sends what the person chose", async () => {
    const network = installNetwork(
      companyRoutes({
        ...ATTRIBUTES,
        [PREVIEW]: () =>
          json(
            200,
            preview({
              attributes: { [FOLLOWERS]: 0 },
              mapping: { domain: 1, email: 2 },
              skippedCount: 1,
              skipped: [
                {
                  row: 1,
                  part: "attribute",
                  reason: "value_does_not_fit",
                  attribute: "Followers",
                },
              ],
            }),
          ),
      }),
    );
    renderAppAt("/companies/import");
    await screen.findByRole("heading", { level: 1, name: "Import companies" });
    const input = document.querySelector<HTMLInputElement>('input[type="file"]');
    if (input === null) throw new Error("no file input");
    await userEvent.upload(input, new File([CSV], "channels.csv", { type: "text/csv" }));
    expect(await screen.findByText("The value for Followers does not fit its type")).toBeTruthy();
    expect(screen.getByText("One value only")).toBeTruthy();
    const mapping = within(screen.getByRole("group", { name: "Match the columns" }));
    expect(
      mapping.getByRole("combobox", { name: "Followers (company)" }).textContent,
    ).not.toContain("Not imported");
    await pick("Topic (person)", "Not imported");
    await pick("Followers (company)", "Not imported");
    await waitFor(() => {
      expect(network.sent(PREVIEW).at(-1)?.body).toMatchObject({
        mapping: { domain: 1, email: 2 },
        attributes: {},
      });
    });
    await userEvent.click(screen.getByRole("button", { name: /^Import \d/ }));
    await waitFor(() => {
      expect(network.sent(RUN)[0]?.body).toMatchObject({ attributes: { [FOLLOWERS]: 0 } });
    });
  });

  it("CR-261 companies are kept to a number's range, a choice, or not set", async () => {
    const asked: string[] = [];
    const network = installNetwork(
      companyRoutes({
        ...ATTRIBUTES,
        ...Object.fromEntries(
          [
            `attribute=${FOLLOWERS}`,
            `attribute=${FOLLOWERS}&attributeAtLeast=1000`,
            `attribute=${TIER}`,
            `attribute=${TIER}&attributeValue=Gold`,
            `withoutAttribute=${TIER}`,
          ].map((query) => [
            `${LIST}?${query}`,
            () => {
              asked.push(query);
              return json(200, { items: [], next: null, nextCursor: null });
            },
          ]),
        ),
      }),
    );
    renderAppAt("/companies");
    await pick("Saved detail", "Followers");
    await userEvent.type(await screen.findByLabelText("At least"), "1000{enter}");
    expect(await screen.findByText("No companies match this detail")).toBeTruthy();
    await pick("Saved detail", "Tier");
    await pick("Its value", "Gold");
    await pick("Its value", "Not set");
    await waitFor(() => {
      expect(asked).toEqual([
        `attribute=${FOLLOWERS}`,
        `attribute=${FOLLOWERS}&attributeAtLeast=1000`,
        `attribute=${TIER}`,
        `attribute=${TIER}&attributeValue=Gold`,
        `withoutAttribute=${TIER}`,
      ]);
    });
    expect(network).toBeTruthy();
  });

  it("CR-261 people are kept to words a detail contains", async () => {
    const empty = () => json(200, { items: [], next: null, nextCursor: null });
    installNetwork(
      companyRoutes({
        ...ATTRIBUTES,
        [PEOPLE]: empty,
        [`${PEOPLE}?attribute=${TOPIC}`]: empty,
        [`${PEOPLE}?attribute=${TOPIC}&attributeValue=ceramics`]: empty,
      }),
    );
    renderAppAt("/people");
    await pick("Saved detail", "Topic");
    await userEvent.type(await screen.findByLabelText("Contains"), "ceramics{enter}");
    expect(await screen.findByText("Nobody matches this detail")).toBeTruthy();
  });
});
