// T-040: Settings beyond the screens T-040 builds, as CR-043 and CR-058 ask:
// the Slack incoming webhook (AC-F031-3), entered in a side sheet and only
// ever shown masked, and the Gmail push endpoint of a Google provider app
// with a Pub/Sub topic (AC-F019-2), shown beside its redirect URI.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { API, apiError, installNetwork, json, readyRoutes } from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
});

const SLACK = `${API}/v1/notifications/slack`;
const WEBHOOK = "https://hooks.slack.com/services/T000/B000/fake-for-tests";

async function violations(): Promise<string[]> {
  const result = await axe.run(document.body, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map((violation) => violation.id);
}

describe("the Slack setting", () => {
  it("AC-F031-3 saves the workspace's webhook, then shows it masked only", async () => {
    const network = installNetwork({
      ...readyRoutes(),
      [`GET ${SLACK}`]: () => json(200, { enabled: false, masked: null }),
      [`PUT ${SLACK}`]: () => json(200, { enabled: true, masked: "••••ests" }),
    });
    renderAppAt("/settings");
    const section = within(await screen.findByRole("region", { name: "Notifications" }));
    expect(
      await section.findByText(
        "Off. Post interested replies in shared mailboxes to a Slack channel.",
      ),
    ).toBeTruthy();
    await userEvent.click(section.getByRole("button", { name: "Add Slack webhook" }));
    const sheet = within(await screen.findByRole("dialog", { name: "Post to Slack" }));
    await userEvent.type(sheet.getByLabelText("Incoming webhook URL"), WEBHOOK);
    network.routes[`GET ${SLACK}`] = () => json(200, { enabled: true, masked: "••••ests" });
    await userEvent.click(sheet.getByRole("button", { name: "Save webhook" }));
    await waitFor(() => {
      expect(network.sent(`PUT ${SLACK}`)[0]?.body).toEqual({ url: WEBHOOK });
    });
    expect(
      await section.findByText("Posting interested replies in shared mailboxes to ••••ests."),
    ).toBeTruthy();
    expect(document.body.textContent).not.toContain(WEBHOOK);
    expect(await violations()).toEqual([]);
  });

  it("CL-SEC-01 asks to sign in again when the API wants a recent sign-in, and removes it", async () => {
    const network = installNetwork({
      ...readyRoutes(),
      [`GET ${SLACK}`]: () => json(200, { enabled: true, masked: "••••ests" }),
      [`DELETE ${SLACK}`]: () => apiError(403, "auth.recent_sign_in_required"),
    });
    renderAppAt("/settings");
    const section = within(await screen.findByRole("region", { name: "Notifications" }));
    await userEvent.click(await section.findByRole("button", { name: "Remove" }));
    expect(
      await screen.findByText("For a secret like this, sign in again first, then try again."),
    ).toBeTruthy();
    network.routes[`DELETE ${SLACK}`] = () => json(200, { enabled: false, masked: null });
    network.routes[`GET ${SLACK}`] = () => json(200, { enabled: false, masked: null });
    await userEvent.click(section.getByRole("button", { name: "Remove" }));
    expect(await screen.findByText("Slack webhook removed. Nothing more is posted.")).toBeTruthy();
  });
});

describe("the Gmail push endpoint", () => {
  it("AC-F019-2 a Google app with a Pub/Sub topic shows where its push subscription delivers", async () => {
    const redirectUri = `${API}/v1/mailboxes/oauth/callback`;
    const pushEndpoint = `${API}/v1/webhooks/gmail/ws_01JD0000000000000000000001/app_01JD0000000000000000000001`;
    installNetwork({
      ...readyRoutes(),
      [`GET ${API}/v1/provider-apps`]: () =>
        json(200, {
          redirectUri,
          items: [
            {
              id: "app_01JD0000000000000000000001",
              provider: "google",
              name: "Brightside Google",
              scope: "workspace",
              clientId: "brightside.apps.googleusercontent.com",
              secretMasked: "••••4f2a",
              audience: "internal",
              publishingStatus: null,
              tenantId: null,
              pubsubTopic: "projects/brightside-mail/topics/gmail-push",
              secretExpiresOn: null,
              disabled: false,
              brokenAt: null,
              redirectUri,
              pushEndpoint,
              health: {
                status: "active",
                usable: true,
                mailboxes: 1,
                refreshFailures: 0,
                secretExpiresInDays: null,
              },
              createdAt: 1,
              updatedAt: 1,
            },
          ],
        }),
    });
    renderAppAt("/settings/provider-apps");
    await userEvent.click(
      await screen.findByRole("button", { name: "Actions for Brightside Google" }),
    );
    await userEvent.click(await screen.findByRole("menuitem", { name: "Edit" }));
    const sheet = within(await screen.findByRole("dialog", { name: "Edit Brightside Google" }));
    expect(sheet.getByDisplayValue(pushEndpoint)).toBeTruthy();
    expect(sheet.getByLabelText("Push endpoint")).toBeTruthy();
  });
});
