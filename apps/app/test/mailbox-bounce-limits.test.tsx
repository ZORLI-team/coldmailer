// CR-183: one mailbox's own bounce limits, from its menu on the Mailboxes screen.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ACCESS, access } from "./fixtures/attributes.ts";
import { API, installNetwork, json, readyRoutes } from "./fixtures/fake-api.ts";
import { mailbox, sending } from "./fixtures/mailbox-health.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";
import { LIST as DOMAINS, list } from "./fixtures/sending-domains.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
});

const SAM = "sam@trybrightside.example";
const RULES = {
  dailyCap: 40,
  rampStartPerDay: 5,
  rampStepPerDay: 3,
  spacingMinSeconds: 120,
  spacingMaxSeconds: 480,
  bouncePauseRate: 0.02,
  bouncePauseMin: 4,
  firstEmailMaxWords: 120,
  firstEmailMaxLinks: 1,
};

describe("a mailbox's bounce limits", () => {
  it("CR-183 shows the workspace's beside its own, and an empty field follows the workspace", async () => {
    const save = `PUT ${API}/v1/mailboxes/${mailbox().id}/bounce-limits`;
    const own = mailbox({
      sending: sending({ pauseRate: 0.01, ownLimits: { pauseRate: 0.01, pauseMin: null } }),
    });
    const network = installNetwork({
      ...readyRoutes(),
      [ACCESS]: access(["settings.update", "resources.read"]),
      [DOMAINS]: () => json(200, list()),
      [`GET ${API}/v1/mailboxes/health`]: () => json(200, { items: [own] }),
      [`GET ${API}/v1/settings/sending`]: () =>
        json(200, {
          setting: {
            section: "sending",
            value: RULES,
            version: 1,
            updatedAt: null,
            updatedBy: null,
          },
        }),
      [save]: () => json(200, { mailbox: mailbox() }),
    });
    renderAppAt("/mailboxes");
    await userEvent.click(await screen.findByRole("button", { name: `Actions for ${SAM}` }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Edit bounce limits" }));
    const dialog = within(await screen.findByRole("dialog", { name: `Bounce limits of ${SAM}` }));
    expect(await dialog.findByText("The workspace uses 2%.")).toBeTruthy();
    expect(dialog.getByText("The workspace uses 4.")).toBeTruthy();
    const rate = dialog.getByLabelText<HTMLInputElement>("Bounce rate that pauses it (%)");
    expect(rate.value).toBe("1");
    await userEvent.clear(rate);
    await userEvent.type(dialog.getByLabelText("Fewest bounces before it pauses"), "2");
    await userEvent.click(dialog.getByRole("button", { name: "Save bounce limits" }));
    await waitFor(() => {
      expect(network.sent(save)[0]?.body).toEqual({ pauseRate: null, pauseMin: 2 });
    });
    expect(await screen.findByText("Bounce limits saved.")).toBeTruthy();
  });

  it("CR-183 someone who may not change the workspace's settings is not offered them", async () => {
    installNetwork({
      ...readyRoutes(),
      [ACCESS]: access(["mailboxes.connect", "resources.read"]),
      [DOMAINS]: () => json(200, list()),
      [`GET ${API}/v1/mailboxes/health`]: () => json(200, { items: [mailbox()] }),
    });
    renderAppAt("/mailboxes");
    await userEvent.click(await screen.findByRole("button", { name: `Actions for ${SAM}` }));
    expect(await screen.findByRole("menuitem", { name: "Edit sender details" })).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: "Edit bounce limits" })).toBeNull();
  });
});
