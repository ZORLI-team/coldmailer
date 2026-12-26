// CR-157 (AC-F013-2): sharing a connected mailbox, or making it private
// again, from the Mailboxes screen: what it changes is said first, only the
// one who connected the mailbox may, and a refusal names the campaigns that
// use it.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  API,
  apiError,
  installNetwork,
  json,
  readyRoutes,
  type Routes,
} from "./fixtures/fake-api.ts";
import { mailbox } from "./fixtures/mailbox-health.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
});

const SAM = "sam@trybrightside.example";
const HEALTH = `GET ${API}/v1/mailboxes/health`;
const SCOPE = `PUT ${API}/v1/resources/mailbox/${mailbox().id}/scope`;
const CAMPAIGN_ID = "cmp_01JD0000000000000000000001";

function routes(items: unknown[], extra: Routes = {}): Routes {
  return {
    ...readyRoutes(),
    [HEALTH]: () => json(200, { items }),
    [`GET ${API}/v1/domains`]: () =>
      json(200, {
        items: [],
        suggestions: [],
        mainDomain: null,
        cloudflare: { connected: false, masked: null },
      }),
    ...extra,
  };
}

const changed = (scope: string) => () =>
  json(200, {
    resource: {
      type: "mailbox",
      id: mailbox().id,
      scope,
      ownerId: "user-1",
      state: "active",
    },
  });

describe("sharing a connected mailbox", () => {
  it("AC-F013-2 CR-157 shares a private mailbox once the owner has read what it opens", async () => {
    let visibility = "personal";
    const network = installNetwork(
      routes([], {
        [HEALTH]: () => json(200, { items: [mailbox({ visibility })] }),
        [SCOPE]: () => {
          visibility = "shared";
          return changed("shared")();
        },
      }),
    );
    renderAppAt("/mailboxes");
    await userEvent.click(await screen.findByRole("button", { name: `Share ${SAM}` }));
    const dialog = await screen.findByRole("dialog", {
      name: `Share ${SAM} with this workspace?`,
    });
    expect(dialog.textContent).toContain("including the ones already there");
    expect(network.sent(SCOPE)).toHaveLength(0);
    const found = await axe.run(dialog, { rules: { "color-contrast": { enabled: false } } });
    expect(found.violations.map((each) => each.id)).toEqual([]);

    await userEvent.click(within(dialog).getByRole("button", { name: "Share mailbox" }));
    expect(await screen.findByText(`${SAM} is shared with this workspace.`)).toBeTruthy();
    expect(network.sent(SCOPE)).toHaveLength(1);
    expect(await screen.findByRole("button", { name: `Make private: ${SAM}` })).toBeTruthy();
    expect(screen.getByText("Google, shared")).toBeTruthy();
  });

  it("AC-F013-2 CR-157 makes a shared mailbox private, and Cancel changes nothing", async () => {
    const network = installNetwork(routes([mailbox()], { [SCOPE]: changed("personal") }));
    renderAppAt("/mailboxes");
    const open = async () => {
      await userEvent.click(await screen.findByRole("button", { name: `Make private: ${SAM}` }));
      return await screen.findByRole("dialog", { name: `Make ${SAM} private?` });
    };
    await userEvent.click(within(await open()).getByRole("button", { name: "Cancel" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(network.sent(SCOPE)).toHaveLength(0);
    await userEvent.click(within(await open()).getByRole("button", { name: "Make private" }));
    expect(await screen.findByText(`${SAM} is private.`)).toBeTruthy();
    expect(network.sent(SCOPE)).toHaveLength(1);
  });

  it("AC-F013-2 CR-157 a mailbox a campaign uses stays shared, with a link to that campaign", async () => {
    installNetwork(
      routes([mailbox()], {
        [SCOPE]: () =>
          apiError(409, "ownership.in_use", { usedBy: [`campaigns:${CAMPAIGN_ID}`] }, "In use."),
        [`GET ${API}/v1/campaigns`]: () =>
          json(200, {
            items: [{ id: CAMPAIGN_ID, name: "Agency finance leads" }],
            next: null,
            nextCursor: null,
          }),
      }),
    );
    renderAppAt("/mailboxes");
    await userEvent.click(await screen.findByRole("button", { name: `Make private: ${SAM}` }));
    await userEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Make private" }),
    );
    expect(await screen.findByText(/A campaign sends from this mailbox/)).toBeTruthy();
    const link = await screen.findByRole("link", { name: "Agency finance leads" });
    expect(link.getAttribute("href")).toBe(`/campaigns/${CAMPAIGN_ID}?tab=settings`);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("AC-F013-2 CR-157 is offered only to the one who connected the mailbox, in a role that may share", async () => {
    const access = `GET ${API}/v1/auth/access`;
    installNetwork(routes([mailbox({ mine: false })]));
    const first = renderAppAt("/mailboxes");
    expect(await screen.findByText("Google, shared by a teammate")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Make private/ })).toBeNull();
    first.unmount();

    installNetwork(
      routes([mailbox()], {
        [access]: () =>
          json(200, { access: { role: "reviewer", isOwner: false, permissions: [] } }),
      }),
    );
    renderAppAt("/mailboxes");
    await screen.findByText("Google, shared");
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: /^Make private/ })).toBeNull();
    });
  });
});
