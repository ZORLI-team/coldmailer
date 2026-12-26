// CR-131 in the app: commitments suggested from sent mail wait under "Suggested
// from your sent mail" with Keep (correcting the words and kind first) and
// Dismiss; the company page shows the timeline newest first with what each
// entry is, a link to its conversation and "Show older"; an Owner or Admin
// re-reads old account memory in Settings → Attributes and is told what
// changed, kind by kind, while a member does not see it.
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ACCOUNT,
  ACCOUNT_COMPANY,
  account,
  accountRoutes,
  commitment,
  DISMISS_SUGGESTION,
  KEEP_SUGGESTION,
  OLDER_TIMELINE,
  usualDiscount,
} from "./fixtures/account.ts";
import { settingsRoutes } from "./fixtures/attributes.ts";
import { companyRoutes } from "./fixtures/companies.ts";
import { API, installNetwork, json } from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

for (const name of ["setPointerCapture", "releasePointerCapture", "hasPointerCapture"] as const)
  if (!(name in Element.prototype))
    Object.defineProperty(Element.prototype, name, { value: () => false });
if (!("scrollIntoView" in Element.prototype))
  Object.defineProperty(Element.prototype, "scrollIntoView", { value: () => undefined });

beforeEach(() => {
  resetSdk();
});

const REREAD = `POST ${API}/v1/companies/account-memory/reread`;

function suggested(extra = {}) {
  return companyRoutes(
    accountRoutes({
      [ACCOUNT]: () => json(200, account({ suggestions: [usualDiscount()] })),
      ...extra,
    }),
  );
}

async function suggestedSection() {
  return within(
    (await screen.findByRole("heading", { name: "Suggested from your sent mail" })).closest(
      "section",
    ) as HTMLElement,
  );
}

describe("suggested commitments", () => {
  it("CR-131 they wait under Suggested from your sent mail, with who, when and that the AI read them", async () => {
    installNetwork(suggested());
    renderAppAt(`/companies/${ACCOUNT_COMPANY}`);
    const section = await suggestedSection();
    expect(section.getByText("the usual discount applies to your first order")).toBeTruthy();
    expect(section.getByText("Discount")).toBeTruthy();
    expect(section.getByText(/to Raj Patel · 3 Nov 2026 · read by/)).toBeTruthy();
  });

  it("CR-131 Keep corrects the words first and sends only what changed", async () => {
    const network = installNetwork(
      suggested({
        [KEEP_SUGGESTION]: () =>
          json(200, {
            commitment: commitment({ kind: "discount", text: "10% off your first order" }),
            suggestion: usualDiscount({ status: "kept" }),
          }),
      }),
    );
    renderAppAt(`/companies/${ACCOUNT_COMPANY}`);
    const section = await suggestedSection();
    await userEvent.click(
      section.getByRole("button", {
        name: "Keep: the usual discount applies to your first order",
      }),
    );
    const dialog = within(await screen.findByRole("dialog"));
    const words = dialog.getByRole("textbox", { name: "What was said" });
    await userEvent.clear(words);
    await userEvent.type(words, "10% off your first order");
    await userEvent.click(dialog.getByRole("button", { name: "Keep" }));
    // CR-133: the figure is sent from its own fields (here left empty), not read from the words.
    expect(network.sent(KEEP_SUGGESTION)[0]?.body).toEqual({
      text: "10% off your first order",
      value: null,
    });
  });

  it("CR-131 Dismiss forgets one; with none waiting the section is not shown", async () => {
    const network = installNetwork(
      suggested({ [DISMISS_SUGGESTION]: () => json(200, usualDiscount({ status: "dismissed" })) }),
    );
    renderAppAt(`/companies/${ACCOUNT_COMPANY}`);
    const section = await suggestedSection();
    await userEvent.click(
      section.getByRole("button", {
        name: "Dismiss: the usual discount applies to your first order",
      }),
    );
    // It cannot be undone, so it asks first (CR-225).
    expect(network.sent(DISMISS_SUGGESTION)).toHaveLength(0);
    const dialog = await screen.findByRole("dialog", { name: "Dismiss this suggestion?" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Dismiss" }));
    expect(network.sent(DISMISS_SUGGESTION)).toHaveLength(1);
    network.routes[ACCOUNT] = () => json(200, account());
    expect(await screen.findByRole("heading", { name: "What we have told them" })).toBeTruthy();
  });
});

describe("the company's timeline", () => {
  it("CR-131 lists who said what to whom, newest first, with each entry's kind and its conversation", async () => {
    installNetwork(companyRoutes(accountRoutes()));
    renderAppAt(`/companies/${ACCOUNT_COMPANY}`);
    const section = within(
      (await screen.findByRole("heading", { name: "Timeline" })).closest("section") as HTMLElement,
    );
    expect(
      await section.findByText("Note edited (version 2): Ana signs off on new tools."),
    ).toBeTruthy();
    const items = section.getAllByRole("listitem").map((item) => item.textContent);
    expect(items[0]).toContain("Note");
    expect(items[1]).toContain("From raj@copperleafdigital.example: Re: Supplier payments");
    expect(items[1]).toContain("Looks fair. Copying Ana, who decides.");
    expect(items[2]).toContain("Told Raj Patel: The Team plan is $49 per user per month.");
    expect(items[2]).toContain("from an email");
    const open = section.getAllByRole("link", { name: "Open the conversation" });
    expect(open[0]?.getAttribute("href")).toContain("thread=thr_01JD0000000000000000000001");
  });

  it("CR-131 Show older adds the next page and disappears on the last one", async () => {
    const network = installNetwork(companyRoutes(accountRoutes()));
    renderAppAt(`/companies/${ACCOUNT_COMPANY}`);
    await userEvent.click(await screen.findByRole("button", { name: "Show older" }));
    expect(
      await screen.findByText("Sent to raj@copperleafdigital.example: Supplier payments"),
    ).toBeTruthy();
    expect(network.sent(OLDER_TIMELINE)).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Show older" })).toBeNull();
  });
});

describe("re-reading old account memory", () => {
  it("CR-131 an Owner or Admin re-reads all of it, page by page, and is told what changed", async () => {
    let calls = 0;
    const network = installNetwork({
      ...settingsRoutes([], ["settings.update", "resources.read"]),
      [REREAD]: () => {
        calls += 1;
        return json(
          200,
          calls === 1
            ? {
                priceLocks: 2,
                introductionsDropped: 1,
                suggested: 3,
                messagesRead: 200,
                teamRead: true,
                next: "msg_01JD0000000000000000000009",
              }
            : {
                priceLocks: 0,
                introductionsDropped: 0,
                suggested: 1,
                messagesRead: 12,
                teamRead: true,
                next: null,
                nextCursor: null,
              },
        );
      },
    });
    renderAppAt("/settings/attributes");
    await userEvent.click(await screen.findByRole("button", { name: "Re-read old memory" }));
    expect(
      await screen.findByText(
        "Done. Price locks now kept as terms: 2. Teammates no longer listed as named colleagues: 1. Promises waiting as suggestions: 4. Sent emails read: 212.",
      ),
    ).toBeTruthy();
    expect(network.sent(REREAD).map((each) => each.body)).toEqual([
      {},
      { after: "msg_01JD0000000000000000000009" },
    ]);
  });

  it("CR-131 a member does not see it", async () => {
    installNetwork(settingsRoutes([], ["resources.read"]));
    renderAppAt("/settings/attributes");
    expect(await screen.findByRole("heading", { name: "Attributes" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Re-read old memory" })).toBeNull();
  });
});
