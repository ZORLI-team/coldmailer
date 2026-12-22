// T-040, as CR-043 and CR-058 ask: the Gmail push endpoint of a Google
// provider app with a Pub/Sub topic (AC-F019-2), shown beside its redirect URI.
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { API, installNetwork, json, readyRoutes } from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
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
              pubsubTopic: "projects/brightside-mail/topics/gmail-push",
              disabled: false,
              brokenAt: null,
              redirectUri,
              pushEndpoint,
              health: {
                status: "active",
                usable: true,
                mailboxes: 1,
                refreshFailures: 0,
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
