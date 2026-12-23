// T-079: Settings: contact finding (CR-074) in jsdom: which found addresses may
// be enrolled is the workspace's choice (AC-F039-3).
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

const CONTACT_SETTING = `GET ${API}/v1/settings/contact_finding`;
const SAVE_CONTACT = `PUT ${API}/v1/settings/contact_finding`;
function setting(section: string, value: Record<string, unknown>, version = 0) {
  return {
    setting: {
      section,
      scope: "workspace",
      layer: "workspace",
      value,
      source: version === 0 ? "default" : "workspace",
      version,
      updatedAt: null,
      updatedBy: null,
      limits: [],
    },
  };
}

const RULES = { acceptRisky: false, allowFreeMail: false };

function routes(extra: Routes = {}): Routes {
  return {
    ...readyRoutes(),
    [CONTACT_SETTING]: () => json(200, setting("contact_finding", RULES)),
    ...extra,
  };
}

async function violations(): Promise<string[]> {
  const result = await axe.run(document.body, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map((violation) => violation.id);
}

describe("Settings: contact finding", () => {
  it("AC-F039-3 the settings page leads to contact finding", async () => {
    installNetwork(routes());
    renderAppAt("/settings");
    const section = await screen.findByRole("region", { name: "Finding prospects" });
    await userEvent.click(within(section).getByRole("link", { name: "Open contact finding" }));
    await screen.findByRole("heading", { level: 1, name: "Contact finding" });
    expect(currentPath()).toBe("/settings/contact-finding");
  });

  it("CR-139 a Member sees the settings but cannot change them", async () => {
    installNetwork(
      routes({
        [`GET ${API}/v1/auth/access`]: () =>
          json(200, {
            access: { role: "member", isOwner: false, permissions: ["settings.read"] },
          }),
      }),
    );
    renderAppAt("/settings/contact-finding");
    expect(await screen.findByText("Only Owners and Admins can change these.")).toBeTruthy();
    // A disabled fieldset turns it off without its own disabled attribute.
    const risky = await screen.findByRole("switch", { name: "Enrol risky addresses" });
    expect(risky.matches(":disabled")).toBe(true);
  });

  it("CL-UI-03 a change the API refuses for want of permission says so", async () => {
    installNetwork(routes({ [SAVE_CONTACT]: () => apiError(403, "auth.forbidden") }));
    renderAppAt("/settings/contact-finding");
    await userEvent.click(await screen.findByRole("switch", { name: "Enrol risky addresses" }));
    expect(await screen.findByText(/Only workspace admins can change these settings/)).toBeTruthy();
  });

  it("AC-F039-3 only valid addresses by default; risky and free mail addresses are allowed by choice", async () => {
    const network = installNetwork(
      routes({
        [SAVE_CONTACT]: () =>
          json(200, setting("contact_finding", { ...RULES, acceptRisky: true }, 1)),
      }),
    );
    renderAppAt("/settings/contact-finding");
    const risky = await screen.findByRole("switch", { name: "Enrol risky addresses" });
    const freeMail = screen.getByRole("switch", { name: "Enrol free mail addresses" });
    expect(risky.getAttribute("aria-checked")).toBe("false");
    expect(freeMail.getAttribute("aria-checked")).toBe("false");
    expect(await violations()).toEqual([]);
    await userEvent.click(risky);
    await waitFor(() => {
      expect(network.sent(SAVE_CONTACT)[0]?.body).toEqual({
        value: { ...RULES, acceptRisky: true },
        version: 0,
      });
    });
    await screen.findByText("Risky addresses can be enrolled.");
  });

  it("CL-UI-03 a change someone else saved first is refused, said, and loaded again", async () => {
    const network = installNetwork(
      routes({ [SAVE_CONTACT]: () => apiError(409, "resource.conflict") }),
    );
    renderAppAt("/settings/contact-finding");
    await userEvent.click(await screen.findByRole("switch", { name: "Enrol free mail addresses" }));
    expect(await screen.findByText(/Someone else changed these settings just now/)).toBeTruthy();
    await waitFor(() => {
      expect(network.sent(CONTACT_SETTING).length).toBeGreaterThan(1);
    });
  });

  it("CL-UI-04 shows a problem when contact finding cannot load", async () => {
    installNetwork(routes({ [CONTACT_SETTING]: () => apiError(500, "internal.unexpected") }));
    renderAppAt("/settings/contact-finding");
    expect(
      await screen.findByText(
        "Try again in a moment. If it keeps happening, quote reference cor_test when you ask for help.",
      ),
    ).toBeTruthy();
  });
});
