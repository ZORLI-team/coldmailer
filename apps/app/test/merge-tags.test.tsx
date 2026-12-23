// CR-164: what every email says about the sender, written once: Company
// details in Settings, a mailbox's sender details from its menu, the tags
// offered where text is written, and the checks and footers that use them.
// From a scripted network.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { tagName, tagProblem } from "../src/components/merge-tags/tags.ts";
import { CAMPAIGN, CAMPAIGN_ID, campaign, campaignRoutes } from "./fixtures/campaigns.ts";
import { API, installNetwork, json, readyRoutes, type Routes } from "./fixtures/fake-api.ts";
import { mailbox } from "./fixtures/mailbox-health.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";
import { MAILBOX_ID } from "./fixtures/sequences.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

for (const name of ["setPointerCapture", "releasePointerCapture", "hasPointerCapture"] as const)
  if (!(name in Element.prototype))
    Object.defineProperty(Element.prototype, name, { value: () => false });
if (!("scrollIntoView" in Element.prototype))
  Object.defineProperty(Element.prototype, "scrollIntoView", { value: () => undefined });

beforeEach(() => {
  resetSdk();
});

const COMPANY = `${API}/v1/settings/company_details`;
const FOOTER = `${API}/v1/settings/compliance_footer`;
const SAM = mailbox();
const SENDERS = `GET ${API}/v1/mailboxes/sender-details`;
const SAVE_SENDER = `PUT ${API}/v1/mailboxes/${SAM.id}/sender-details`;
const NO_COMPANY = { name: "", email: "", phone: "", website: "", tags: [] };
const NO_FOOTER = { postalAddress: "", optOutLine: "" };
const SHARED_FOOTER = {
  postalAddress: "Brightside, 1 Example Street, London",
  optOutLine: "Rather not hear from me? {{unsubscribe_link}}",
};
const BLANK_SENDER = {
  mailboxId: SAM.id,
  address: SAM.address,
  displayName: "Sam Patel",
  name: "",
  title: "",
  phone: "",
  bookingLink: "",
  tags: [] as { name: string; value: string }[],
  editable: true,
};

const setting = (section: string, value: Record<string, unknown>, version = 1) =>
  json(200, { setting: { section, value, version, updatedAt: null, updatedBy: null } });

function settingRoutes(company: object = NO_COMPANY, footer: object = NO_FOOTER): Routes {
  return {
    [`GET ${COMPANY}`]: () => setting("company_details", { ...company }),
    [`GET ${FOOTER}`]: () => setting("compliance_footer", { ...footer }, 4),
    [SENDERS]: () => json(200, { items: [BLANK_SENDER] }),
  };
}

async function violations(): Promise<string[]> {
  const result = await axe.run(document.body, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map((violation) => violation.id);
}

describe("the tags' names", () => {
  it("CR-164 a typed name becomes a tag's, and one that cannot be saved says why", () => {
    expect(tagName("VAT number!")).toBe("vat_number");
    const problem = (...tags: [string, string][]) =>
      tagProblem(
        "company",
        tags.map(([name, value]) => ({ name, value })),
        tags.length - 1,
      );
    expect(problem(["vat_number", "GB1"])).toBeNull();
    expect(problem(["", ""])).toBeNull();
    expect(problem(["email", "x"])).toBe("custom.problem.builtIn");
    expect(problem(["1st", "x"])).toBe("custom.problem.name");
    expect(problem(["vat", "x"], ["vat", "y"])).toBe("custom.problem.twice");
    expect(problem(["vat", " "])).toBe("custom.problem.incomplete");
  });
});

describe("company details", () => {
  it("CR-164 saves the company, its own tags and the footer from one place", async () => {
    const network = installNetwork({
      ...readyRoutes(),
      ...settingRoutes(),
      [`PUT ${COMPANY}`]: () => setting("company_details", NO_COMPANY, 2),
      [`PUT ${FOOTER}`]: () => setting("compliance_footer", NO_FOOTER, 5),
    });
    renderAppAt("/settings");
    const section = within(await screen.findByRole("region", { name: "Company details" }));
    await section.findByText(/^Not set\./);
    await userEvent.click(section.getByRole("button", { name: "Edit" }));
    const sheet = within(await screen.findByRole("dialog", { name: "Company details" }));
    await userEvent.type(sheet.getByLabelText("Company name"), "Brightside");
    await userEvent.type(sheet.getByLabelText("Website"), "https://brightside.example");
    await userEvent.type(sheet.getByLabelText("Postal address"), "1 Example Street, London");
    await userEvent.type(sheet.getByLabelText("Opt-out line"), "Rather not hear from me?");
    await userEvent.click(sheet.getByRole("button", { name: "Add a tag to the opt-out line" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "unsubscribe link" }));
    await userEvent.click(sheet.getByRole("button", { name: "Add your own tag" }));
    await userEvent.type(sheet.getByLabelText("Tag 1 name"), "VAT number");
    expect(sheet.getByText("Used as {{our_vat_number}}")).toBeTruthy();
    const save = sheet.getByRole<HTMLButtonElement>("button", { name: "Save company details" });
    expect(save.disabled).toBe(true);
    await userEvent.type(sheet.getByLabelText("Tag 1 text"), "GB123");
    expect(await violations()).toEqual([]);
    await userEvent.click(save);
    await screen.findByText("Company details saved");
    expect(network.sent(`PUT ${COMPANY}`)[0]?.body).toEqual({
      value: {
        name: "Brightside",
        email: "",
        phone: "",
        website: "https://brightside.example",
        tags: [{ name: "vat_number", value: "GB123" }],
      },
      version: 1,
    });
    expect(network.sent(`PUT ${FOOTER}`)[0]?.body).toEqual({
      value: {
        postalAddress: "1 Example Street, London",
        optOutLine: "Rather not hear from me? {{unsubscribe_link}}",
      },
      version: 4,
    });
  });

  it("CR-164 writes only what changed, and says when the footer is missing", async () => {
    const network = installNetwork({
      ...readyRoutes(),
      ...settingRoutes({ ...NO_COMPANY, name: "Brightside" }),
      [`PUT ${COMPANY}`]: () => setting("company_details", NO_COMPANY, 2),
    });
    renderAppAt("/settings");
    const section = within(await screen.findByRole("region", { name: "Company details" }));
    await section.findByText(/^Brightside\. Postal address or opt-out line missing\./);
    await userEvent.click(section.getByRole("button", { name: "Edit" }));
    const sheet = within(await screen.findByRole("dialog"));
    await userEvent.type(sheet.getByLabelText("Phone"), "020 7946 0000");
    await userEvent.click(sheet.getByRole("button", { name: "Save company details" }));
    await screen.findByText("Company details saved");
    expect(network.sent(`PUT ${COMPANY}`)).toHaveLength(1);
    expect(network.sent(`PUT ${FOOTER}`)).toHaveLength(0);
  });
});

describe("sender details", () => {
  function routes(extra: Routes = {}): Routes {
    return {
      ...readyRoutes(),
      ...settingRoutes(),
      [`GET ${API}/v1/mailboxes/health`]: () => json(200, { items: [SAM] }),
      [`GET ${API}/v1/domains`]: () =>
        json(200, {
          items: [],
          suggestions: [],
          mainDomain: null,
          cloudflare: { connected: false, masked: null },
        }),
      [`GET ${API}/v1/mailboxes/signatures`]: () =>
        json(200, {
          items: [{ mailboxId: SAM.id, address: SAM.address, text: "Sam,", editable: true }],
        }),
      ...extra,
    };
  }
  async function choose(item: string) {
    await userEvent.click(
      await screen.findByRole("button", { name: `Actions for ${SAM.address}` }),
    );
    await userEvent.click(await screen.findByRole("menuitem", { name: item }));
    return within(await screen.findByRole("dialog"));
  }

  it("CR-164 a mailbox's are edited from its menu", async () => {
    const network = installNetwork(
      routes({ [SAVE_SENDER]: () => json(200, { ...BLANK_SENDER, title: "Founder" }) }),
    );
    renderAppAt("/mailboxes");
    const dialog = await choose("Edit sender details");
    await userEvent.type(await dialog.findByLabelText("Job title"), "Founder");
    expect(dialog.getByText("Used as {{sender_name}}. Left empty, it is Sam Patel.")).toBeTruthy();
    expect(await violations()).toEqual([]);
    await userEvent.click(dialog.getByRole("button", { name: "Save sender details" }));
    await screen.findByText("Sender details saved.");
    expect(network.sent(SAVE_SENDER)[0]?.body).toEqual({
      name: "",
      title: "Founder",
      phone: "",
      bookingLink: "",
      tags: [],
    });
  });

  it("CR-164 are shown without a way to save them to someone who may not change them", async () => {
    installNetwork(
      routes({ [SENDERS]: () => json(200, { items: [{ ...BLANK_SENDER, editable: false }] }) }),
    );
    renderAppAt("/mailboxes");
    const dialog = await choose("Edit sender details");
    expect((await dialog.findByLabelText<HTMLInputElement>("Name")).readOnly).toBe(true);
    expect(dialog.queryByRole("button", { name: "Save sender details" })).toBeNull();
    expect(dialog.queryByRole("button", { name: "Add your own tag" })).toBeNull();
  });

  it("CR-164 a signature takes a tag from the menu, the added ones too", async () => {
    installNetwork(
      routes({
        [SENDERS]: () =>
          json(200, {
            items: [{ ...BLANK_SENDER, tags: [{ name: "pronouns", value: "they/them" }] }],
          }),
      }),
    );
    renderAppAt("/mailboxes");
    const dialog = await choose("Edit its signature");
    const text = await dialog.findByRole<HTMLTextAreaElement>("textbox", { name: "Signature" });
    await userEvent.click(dialog.getByRole("button", { name: "Add a tag to the signature" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "sender pronouns" }));
    expect(text.value).toBe("Sam, {{sender_pronouns}}");
  });
});

describe("a campaign", () => {
  it("CR-164 says which tags have no text, and where to write them", async () => {
    const check = (mailboxId: string | null, slots: string[]) => ({
      key: "tags",
      mailboxId,
      ok: false,
      problem: "tags_empty",
      slots,
    });
    installNetwork(
      campaignRoutes({
        [CAMPAIGN]: () =>
          json(
            200,
            campaign({
              checks: [
                check(null, ["our_phone", "our_website"]),
                check(MAILBOX_ID, ["sender_title"]),
              ],
            }),
          ),
      }),
    );
    renderAppAt(`/campaigns/${CAMPAIGN_ID}`);
    await screen.findByText(
      "The emails use {{our_phone}} and {{our_website}}, which your company details do not say yet.",
    );
    const link = screen.getByRole("link", { name: "Open company details" });
    expect(link.getAttribute("href")).toBe("/settings#company-details");
    expect(screen.getByText(/^The emails use \{\{sender_title\}\}, which the sender/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open mailboxes" })).toBeTruthy();
  });

  it("CR-164 ends with the company's footer unless it is given its own", async () => {
    const UPDATE = `PUT ${API}/v1/campaigns/${CAMPAIGN_ID}`;
    const network = installNetwork({
      ...campaignRoutes({
        [CAMPAIGN]: () => json(200, campaign({ footer: null })),
        [UPDATE]: () => json(200, campaign({ footer: null })),
      }),
      ...settingRoutes(NO_COMPANY, SHARED_FOOTER),
    });
    renderAppAt(`/campaigns/${CAMPAIGN_ID}#campaign-rules`);
    const rules = within(await screen.findByRole("form", { name: "Sending rules" }));
    const own = await rules.findByRole("checkbox", {
      name: "Use a different footer for this campaign",
    });
    expect(rules.queryByLabelText("Postal address")).toBeNull();
    await userEvent.click(rules.getByRole("button", { name: "Save sending rules" }));
    await waitFor(() => {
      expect(network.sent(UPDATE)[0]?.body).toMatchObject({ footer: null });
    });
    await userEvent.click(own);
    await userEvent.type(rules.getByLabelText("Postal address"), "2 Other Street, Leeds");
    await userEvent.click(rules.getByRole("button", { name: "Save sending rules" }));
    await waitFor(() => {
      expect(network.sent(UPDATE)[1]?.body).toMatchObject({
        footer: { postalAddress: "2 Other Street, Leeds" },
      });
    });
  });
});
