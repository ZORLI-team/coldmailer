// CR-158: Settings: booked meetings in jsdom: connecting Cal.com (the address
// and secret to paste there, shown once) and Calendly (a token), what each
// connection has received, and removing one. Fake values only.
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
import { currentPath, renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
});

const PATH = "/settings/booking";
const LIST = `GET ${API}/v1/booking-connections`;
const ADD = `POST ${API}/v1/booking-connections`;
const ID = "bkc_01JD0000000000000000000001";
const REMOVE = `DELETE ${API}/v1/booking-connections/${ID}`;
const URL_GIVEN = `${API}/v1/webhooks/bookings/ws_01JD0000000000000000000001/${ID}`;
const SECRET = "fake-booking-secret-for-tests";

function connection(overrides: Record<string, unknown> = {}) {
  return {
    id: ID,
    provider: "calcom",
    label: "Dana",
    url: URL_GIVEN,
    lastReceivedAt: null,
    createdAt: Date.UTC(2026, 10, 16),
    createdBy: "u1",
    ...overrides,
  };
}

function routes(items: unknown[] = [], extra: Routes = {}): Routes {
  return { ...readyRoutes(), [LIST]: () => json(200, { items, max: 20 }), ...extra };
}

async function violations(): Promise<string[]> {
  const result = await axe.run(document.body, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map((violation) => violation.id);
}

describe("Settings: booked meetings", () => {
  it("CR-158 the settings page leads to booked meetings", async () => {
    installNetwork(routes());
    renderAppAt("/settings");
    const section = await screen.findByRole("region", { name: "Meetings" });
    await userEvent.click(within(section).getByRole("link", { name: "Open booked meetings" }));
    await screen.findByRole("heading", { level: 1, name: "Booked meetings" });
    expect(currentPath()).toBe(PATH);
    expect(await screen.findByText("Nothing connected yet")).toBeTruthy();
  });

  it("CR-158 Cal.com answers an address and a secret to paste, until they are added", async () => {
    const network = installNetwork(
      routes([], { [ADD]: () => json(201, { connection: connection(), secret: SECRET }) }),
    );
    renderAppAt(PATH);
    await userEvent.type(await screen.findByLabelText("Whose Cal.com is it?"), " Dana ");
    await userEvent.click(screen.getByRole("button", { name: "Get the address and secret" }));
    expect(network.sent(ADD)[0]?.body).toEqual({ provider: "calcom", label: "Dana" });
    expect(await screen.findByText("Now add it in Cal.com")).toBeTruthy();
    expect(screen.getByText(URL_GIVEN)).toBeTruthy();
    expect(screen.getByText(SECRET)).toBeTruthy();
    const link = screen.getByRole("link", { name: "Settings, Developer, Webhooks" });
    expect(link.getAttribute("href")).toBe("https://app.cal.com/settings/developer/webhooks");
    expect(await violations()).toEqual([]);
    await userEvent.click(screen.getByRole("button", { name: "I have added it" }));
    expect(screen.queryByText(SECRET)).toBeNull();
  });

  it("CR-158 Calendly is connected with a token, and a refused one is explained", async () => {
    let refuse = true;
    const network = installNetwork(
      routes([], {
        [ADD]: () =>
          refuse
            ? apiError(422, "booking.token_scopes")
            : json(201, {
                connection: connection({ provider: "calendly", label: "Dana Okafor" }),
                secret: null,
              }),
      }),
    );
    renderAppAt(PATH);
    const token = await screen.findByLabelText("Personal access token");
    await userEvent.type(token, "fake-token");
    await userEvent.click(screen.getByRole("button", { name: "Connect Calendly" }));
    expect(await screen.findByText(/This token may not receive bookings/)).toBeTruthy();
    refuse = false;
    await userEvent.click(screen.getByRole("button", { name: "Connect Calendly" }));
    await screen.findByText("Calendly is connected.");
    expect(network.sent(ADD).at(-1)?.body).toEqual({ provider: "calendly", token: "fake-token" });
    expect((token as HTMLInputElement).value).toBe("");
  });

  it("CR-158 each connection says whether it was heard from, and is removed after a question", async () => {
    const network = installNetwork(
      routes(
        [
          connection(),
          connection({
            id: "bkc_01JD0000000000000000000002",
            provider: "calendly",
            label: "Lee Park",
            lastReceivedAt: Date.UTC(2026, 10, 17, 9),
          }),
        ],
        { [REMOVE]: () => json(200, { removed: ID }) },
      ),
    );
    renderAppAt(PATH);
    const dana = (await screen.findByText("Dana")).closest("tr");
    const lee = screen.getByText("Lee Park").closest("tr");
    if (dana === null || lee === null) throw new Error("no rows");
    expect(within(dana).getByText("Nothing received yet")).toBeTruthy();
    expect(within(lee).getByText(/Last heard from 17 Nov/)).toBeTruthy();
    expect(await violations()).toEqual([]);
    await userEvent.click(within(dana).getByRole("button", { name: "Remove Dana" }));
    const dialog = await screen.findByRole("dialog", { name: "Remove Dana?" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Remove" }));
    await waitFor(() => {
      expect(network.sent(REMOVE)).toHaveLength(1);
    });
    await screen.findByText("Removed.");
  });

  it("CR-158 a Member sees the connections but cannot change them", async () => {
    installNetwork(
      routes([connection()], {
        [`GET ${API}/v1/auth/access`]: () =>
          json(200, { access: { role: "member", isOwner: false, permissions: ["settings.read"] } }),
      }),
    );
    renderAppAt(PATH);
    expect(await screen.findByText("Only Owners and Admins can change these.")).toBeTruthy();
    const remove = await screen.findByRole("button", { name: "Remove Dana" });
    expect(remove.matches(":disabled")).toBe(true);
  });

  it("CL-UI-04 shows a problem when the connections cannot load", async () => {
    installNetwork(routes([], { [LIST]: () => apiError(500, "internal.unexpected") }));
    renderAppAt(PATH);
    expect(await screen.findByText(/quote reference cor_test/)).toBeTruthy();
  });
});
