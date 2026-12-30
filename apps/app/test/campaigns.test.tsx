// T-053: the campaign screens (F-042). The list, one campaign with its
// target, launch checks (AC-F042-1), its one primary action (launch, pause,
// resume: AC-F042-4), sending rules (pool, A/B subjects, footer) and its
// enrolments, one of them stuck in sending (Needs a look), then a new
// campaign (in the wizard since T-093), from a scripted network. The
// do-not-contact list is in campaigns-dnc.test.tsx.
import { fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  CAMPAIGN,
  CAMPAIGN_ENROLMENTS,
  CAMPAIGN_ID,
  CAMPAIGNS,
  campaign,
  campaignRoutes,
  CREATE_CAMPAIGN,
  LAUNCH,
  PAUSE,
  UPDATE_CAMPAIGN,
} from "./fixtures/campaigns.ts";
import { API, apiError, installNetwork, json } from "./fixtures/fake-api.ts";
import { wizardRoutes } from "./fixtures/campaign-wizard.ts";
import { OFFER_ID, PERSONA_ID } from "./fixtures/personas.ts";
import { currentPath, renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";
import { MAILBOX_ID, SEQUENCE_ID } from "./fixtures/sequences.ts";
import { openTab } from "./fixtures/tabs.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

for (const name of ["setPointerCapture", "releasePointerCapture", "hasPointerCapture"] as const)
  if (!(name in Element.prototype))
    Object.defineProperty(Element.prototype, name, { value: () => false });
if (!("scrollIntoView" in Element.prototype))
  Object.defineProperty(Element.prototype, "scrollIntoView", { value: () => undefined });

beforeEach(() => {
  resetSdk();
});

async function violations(): Promise<string[]> {
  const result = await axe.run(document.body, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map((violation) => violation.id);
}

const SETTLE = `POST ${API}/v1/sends/msg_01JD0000000000000000000001/settle`;

describe("campaigns", () => {
  it("AC-F042-1 lists campaigns with their state and target, and opens one", async () => {
    installNetwork(campaignRoutes());
    renderAppAt("/campaigns");
    const table = await screen.findByRole("table", { name: "Campaigns, newest first" });
    const row = within(table).getByRole("row", { name: /Agency finance leads/ });
    expect(within(row).getByText("Running")).toBeTruthy();
    expect(within(row).getByText("InvoiceBot to Agency finance lead, version 3")).toBeTruthy();
    await userEvent.click(within(row).getByRole("link", { name: "Agency finance leads" }));
    await screen.findByRole("heading", { level: 1, name: "Agency finance leads" });
    expect(currentPath()).toBe(`/campaigns/${CAMPAIGN_ID}`);
    expect(await violations()).toEqual([]);
  });

  it("CL-UI-04 shows the empty and problem states", async () => {
    installNetwork(
      campaignRoutes({ [CAMPAIGNS]: () => json(200, { items: [], next: null, nextCursor: null }) }),
    );
    renderAppAt("/campaigns");
    expect(await screen.findByText("No campaigns yet")).toBeTruthy();
    installNetwork(campaignRoutes({ [CAMPAIGN]: () => apiError(500, "internal.error") }));
    renderAppAt(`/campaigns/${CAMPAIGN_ID}`);
    expect(await screen.findByText("That did not work.")).toBeTruthy();
  });

  it("AC-F042-1 a draft whose checks fail cannot launch and says what to fix", async () => {
    const failing = campaign({
      status: "draft",
      launchedAt: null,
      ready: false,
      footer: null,
      checks: [
        { key: "pool", mailboxId: null, ok: true, problem: null, slots: [] },
        { key: "mailbox", mailboxId: MAILBOX_ID, ok: false, problem: "domain_failing", slots: [] },
        { key: "footer", mailboxId: null, ok: false, problem: "footer_missing", slots: [] },
      ],
    });
    installNetwork(campaignRoutes({ [CAMPAIGN]: () => json(200, failing) }));
    renderAppAt(`/campaigns/${CAMPAIGN_ID}`);
    await screen.findByText("Fix these before it can launch or resume.");
    expect(
      screen.getByText(
        "example.com, the domain founder@example.com sends from, fails a DNS check. Its sending domain page shows which record to set.",
      ),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "Fix example.com" }).getAttribute("href")).toBe(
      "/mailboxes/domains#records-to-fix",
    );
    expect(
      screen.getByText("Every email needs a footer with your postal address and an opt-out line."),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "Add the footer" }).getAttribute("href")).toBe(
      `/campaigns/new?draft=${CAMPAIGN_ID}&step=mailboxes`,
    );
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Launch campaign" }).disabled,
    ).toBe(true);
  });

  it("AC-F042-1 CR-118 a sequence's unfilled slots read as plain words with a link to the sequence", async () => {
    const failing = campaign({
      status: "paused",
      ready: false,
      checks: [
        { key: "pool", mailboxId: null, ok: true, problem: null, slots: [] },
        {
          key: "sequence",
          mailboxId: null,
          ok: false,
          problem: "sequence_slots",
          slots: ["accounting_tool", "proof_point", "hours_saved"],
        },
        { key: "footer", mailboxId: null, ok: false, problem: "footer_missing", slots: [] },
      ],
    });
    installNetwork(campaignRoutes({ [CAMPAIGN]: () => json(200, failing) }));
    renderAppAt(`/campaigns/${CAMPAIGN_ID}`);
    await screen.findByText("Fix these before it can launch or resume.");
    expect(
      screen.getByText(
        "The sequence asks your agent to write accounting tool, proof point and hours saved, which research never fills in. Write them yourself in the sequence or take them out.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/proof_point|accounting_tool/)).toBeNull();
    expect(screen.getByRole("link", { name: "Edit the sequence" }).getAttribute("href")).toBe(
      `/sequences/${SEQUENCE_ID}`,
    );
    // Once launched, the footer lives in the campaign's own sending rules.
    const footer = screen.getByRole("link", { name: "Add the footer" });
    expect(footer.getAttribute("href")).toBe(`/campaigns/${CAMPAIGN_ID}#campaign-rules`);
    // CR-153: the link opens the Settings tab, which holds them.
    expect(screen.queryByRole("form", { name: "Sending rules" })).toBeNull();
    await userEvent.click(footer);
    await screen.findByRole("form", { name: "Sending rules" });
    expect(document.getElementById("campaign-rules")).not.toBeNull();
  });

  it("CR-118 a campaign with nobody enrolled points to Review", async () => {
    installNetwork(
      campaignRoutes({
        [CAMPAIGN_ENROLMENTS]: () => json(200, { items: [], next: null, nextCursor: null }),
      }),
    );
    renderAppAt(`/campaigns/${CAMPAIGN_ID}`);
    await openTab("Contacts");
    await screen.findByRole("heading", { name: "No one is enrolled yet" });
    expect(screen.getByRole("link", { name: "Open Review" }).getAttribute("href")).toBe("/review");
  });

  it("AC-F042-1 a draft whose checks pass launches", async () => {
    const network = installNetwork(
      campaignRoutes({
        [CAMPAIGN]: () => json(200, campaign({ status: "draft", launchedAt: null })),
        [LAUNCH]: () => json(200, campaign()),
      }),
    );
    renderAppAt(`/campaigns/${CAMPAIGN_ID}`);
    await screen.findByText("Launch checks pass.");
    await userEvent.click(screen.getByRole("button", { name: "Launch campaign" }));
    // CR-139: it asks first, as the wizard does; nothing is launched until then.
    const dialog = await screen.findByRole("dialog", { name: "Launch Agency finance leads?" });
    expect(network.sent(LAUNCH)).toEqual([]);
    await userEvent.click(within(dialog).getByRole("button", { name: "Launch campaign" }));
    await screen.findByText(/Agency finance leads launched/);
    expect(network.sent(LAUNCH)).toHaveLength(1);
  });

  it("AC-F042-4 a running campaign pauses, and its contacts wait where they are", async () => {
    const network = installNetwork(
      campaignRoutes({ [PAUSE]: () => json(200, campaign({ status: "paused" })) }),
    );
    renderAppAt(`/campaigns/${CAMPAIGN_ID}`);
    await userEvent.click(await screen.findByRole("button", { name: "Pause campaign" }));
    await screen.findByText("Agency finance leads paused. Everyone waits where they are.");
    expect(network.sent(PAUSE)).toHaveLength(1);
  });

  it("AC-F042-1 saves the pool, the A/B subject lines and the footer together", async () => {
    const network = installNetwork(
      campaignRoutes({ [UPDATE_CAMPAIGN]: () => json(200, campaign()) }),
    );
    renderAppAt(`/campaigns/${CAMPAIGN_ID}`);
    await openTab("Settings");
    const rules = within(await screen.findByRole("form", { name: "Sending rules" }));
    // CR-123 UI-13: a subject's slots read as chips, and Add a slot puts one in.
    expect(rules.getByText("subject, by AI")).toBeTruthy();
    const subjectB = rules.getByLabelText("Subject line B");
    await userEvent.clear(subjectB);
    await userEvent.type(subjectB, "Late payers at");
    await userEvent.click(rules.getByRole("button", { name: "Add a fill-in to subject line B" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "company" }));
    expect(subjectB).toHaveProperty("value", "Late payers at {{company}}");
    expect(rules.getByText("company")).toBeTruthy();
    await userEvent.click(rules.getByRole("button", { name: "Save sending rules" }));
    await screen.findByText("Sending rules saved");
    expect(network.sent(UPDATE_CAMPAIGN)[0]?.body).toEqual({
      mailboxIds: [MAILBOX_ID],
      subjects: ["{{ai:subject}}", "Late payers at {{company}}"],
      footer: {
        postalAddress: "[Your postal address]",
        optOutLine: "If this isn't relevant, reply 'stop' and I won't write again.",
      },
      endsOn: null,
    });
  });

  it("CR-260 a campaign that has ended says so, and its last day can be changed", async () => {
    const past = {
      key: "end_date",
      mailboxId: null,
      ok: false,
      problem: "end_date_passed",
      slots: [],
    };
    const ended = campaign({ endsOn: "2026-11-01", ended: true, checks: [past], ready: false });
    const network = installNetwork(
      campaignRoutes({
        [CAMPAIGN]: () => json(200, ended),
        [UPDATE_CAMPAIGN]: () => json(200, ended),
      }),
    );
    renderAppAt(`/campaigns/${CAMPAIGN_ID}?tab=settings`);
    expect(await screen.findByText("Ended")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Change the last day" })).toBeTruthy();
    const last = screen.getByLabelText<HTMLInputElement>("Last day (optional)");
    expect(last.value).toBe("2026-11-01");
    fireEvent.change(last, { target: { value: "2027-01-15" } });
    await userEvent.click(screen.getByRole("button", { name: "Save sending rules" }));
    await screen.findByText("Sending rules saved");
    expect(network.sent(UPDATE_CAMPAIGN)[0]?.body).toMatchObject({ endsOn: "2027-01-15" });
  });

  it("CR-049 an enrolment stuck in sending needs a look, and is marked sent", async () => {
    const network = installNetwork(
      campaignRoutes({
        [SETTLE]: () =>
          json(200, {
            id: "msg_01JD0000000000000000000001",
            mailboxId: MAILBOX_ID,
            threadId: null,
            purpose: "cold",
            idempotencyKey: "enr_01JD0000000000000000000002:2",
            status: "sent",
            createdAt: 1,
          }),
      }),
    );
    renderAppAt(`/campaigns/${CAMPAIGN_ID}`);
    // CR-153: it stands above the tabs, whichever is open.
    await screen.findByText("Needs a look: this email may not have gone.");
    // CR-226: which email it is.
    expect(
      screen.getByText("To rhea@bluekettle.example, from sam@trybrightside.example."),
    ).toBeTruthy();
    await openTab("Contacts");
    const table = await screen.findByRole("table", { name: "Enrolled contacts, newest first" });
    expect(within(table).getByText("Needs a look")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Mark as sent" }));
    await screen.findByText("Marked as sent");
    expect(network.sent(SETTLE)[0]?.body).toEqual({ outcome: "sent" });
  });

  it("AC-F042-1 a new campaign is created as a draft and opens", async () => {
    // Since T-093 a new campaign is made in the wizard: the draft is saved
    // with its persona and sequence, then its pool and footer.
    const fake = wizardRoutes();
    const network = installNetwork(fake.routes);
    fake.attach(network);
    renderAppAt("/campaigns/new");
    await screen.findByRole("heading", { level: 1, name: "What are you selling?" });
    await userEvent.click(screen.getByRole("radio", { name: /^InvoiceBot/ }));
    await userEvent.click(screen.getByRole("button", { name: "Continue to persona" }));
    await userEvent.click(await screen.findByRole("radio", { name: /^Agency finance lead/ }));
    await userEvent.click(screen.getByRole("button", { name: "Continue to sequence" }));
    const name = await screen.findByRole("textbox", { name: "Campaign name" });
    await userEvent.clear(name);
    await userEvent.type(name, "Agency finance leads");
    await userEvent.click(screen.getByRole("radio", { name: /^Agency finance leads/ }));
    await userEvent.click(screen.getByRole("button", { name: "Save and continue" }));
    await userEvent.click(await screen.findByRole("checkbox", { name: /^founder@example.com/ }));
    await userEvent.type(screen.getByLabelText("Postal address"), "1 Example Street, London");
    await userEvent.click(screen.getByRole("button", { name: "Save and continue" }));
    await userEvent.click(await screen.findByRole("button", { name: "Continue to review" }));
    await userEvent.click(await screen.findByRole("link", { name: "Save and finish later" }));
    await screen.findByRole("heading", { level: 1, name: "Agency finance leads" });
    expect(network.sent(CREATE_CAMPAIGN)[0]?.body).toEqual({
      name: "Agency finance leads",
      personaId: PERSONA_ID,
      offerId: OFFER_ID,
      sequenceId: SEQUENCE_ID,
      mailboxIds: [],
      subjects: [],
    });
    expect(network.sent(UPDATE_CAMPAIGN)[0]?.body).toEqual({
      mailboxIds: [MAILBOX_ID],
      footer: {
        postalAddress: "1 Example Street, London",
        optOutLine: "If this isn't relevant, reply 'stop' and I won't write again.",
      },
    });
  });
});
