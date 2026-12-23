// CR-174: choosing instead of typing: the persona editor's tags, places and
// company sizes, and the mail service that fills in the SMTP and IMAP
// servers. The time zone picker is tested on the screens that use it.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { API, installNetwork, json, readyRoutes } from "./fixtures/fake-api.ts";
import { CREATE, persona, personaRoutes } from "./fixtures/personas.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

const LIST = `GET ${API}/v1/mailboxes`;
const OPTIONS = `GET ${API}/v1/mailboxes/connect-options`;
const OPTIONS_BODY = {
  apps: [],
  available: { google: true, smtp: true },
  smtpPorts: [465, 587],
  imapPorts: [993],
};

for (const name of ["setPointerCapture", "releasePointerCapture", "hasPointerCapture"] as const)
  if (!(name in Element.prototype))
    Object.defineProperty(Element.prototype, name, { value: () => false });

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

async function editor() {
  return within(await screen.findByRole("form", { name: "Persona" }));
}

const part = (form: Awaited<ReturnType<typeof editor>>, name: string) =>
  within(form.getByRole("group", { name }));

describe("choosing instead of typing", () => {
  it("CR-174 picks industries, places and a company size instead of typing them", async () => {
    const network = installNetwork(
      personaRoutes({ [CREATE]: () => json(201, persona({ version: 1, contentVersion: 1 })) }),
    );
    renderAppAt("/personas/new");
    const form = await editor();
    await userEvent.type(form.getByLabelText("Name"), "Agencies");
    const companies = part(form, "Companies");
    await userEvent.type(companies.getByRole("combobox", { name: "Industries" }), "agenc");
    await userEvent.click(companies.getByRole("option", { name: "Marketing agencies" }));
    await userEvent.type(companies.getByRole("combobox", { name: "Where" }), "united k{Enter}");
    // Typed text is kept as typed unless it is a suggestion's whole name.
    await userEvent.click(companies.getByRole("button", { name: "Remove united k" }));
    await userEvent.type(companies.getByRole("combobox", { name: "Where" }), "united k");
    await userEvent.click(companies.getByRole("option", { name: "United Kingdom" }));
    const size = companies.getByRole("button", { name: "51 to 200" });
    await userEvent.click(size);
    expect(size.getAttribute("aria-pressed")).toBe("true");
    expect(companies.getByLabelText<HTMLInputElement>("Most staff").value).toBe("200");
    await userEvent.click(companies.getByRole("button", { name: "1,001 or more" }));
    expect(await violations()).toEqual([]);
    await userEvent.click(form.getByRole("button", { name: "Save persona" }));
    await waitFor(() => {
      expect(network.sent(CREATE)[0]?.body).toMatchObject({
        companies: {
          industries: ["Marketing agencies"],
          employeesMin: 1001,
          employeesMax: null,
          locations: ["United Kingdom"],
        },
      });
    });
  });

  it("CR-174 picking a mail service fills in its servers and port, which stay open to change", async () => {
    installNetwork({
      ...readyRoutes(),
      [LIST]: () => json(200, { items: [] }),
      [OPTIONS]: () => json(200, OPTIONS_BODY),
    });
    renderAppAt("/mailboxes/connect");
    await userEvent.click(
      await screen.findByRole("radio", { name: /^Any mailbox with SMTP and IMAP/ }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    const form = within(await screen.findByRole("form", { name: "Connect with SMTP and IMAP" }));
    const service = form.getByRole("combobox", { name: "Mail service" });
    const pick = async (name: string) => {
      await userEvent.click(service);
      await userEvent.click(await screen.findByRole("option", { name }));
    };
    const smtp = form.getByLabelText<HTMLInputElement>("SMTP server");
    const imap = form.getByLabelText<HTMLInputElement>("IMAP server");
    await pick("iCloud Mail");
    expect([smtp.value, imap.value]).toEqual(["smtp.mail.me.com", "imap.mail.me.com"]);
    expect(form.getByRole("radio", { name: /^587/ }).getAttribute("aria-checked")).toBe("true");
    expect(form.getByText(/Needs an app password/)).toBeTruthy();
    await pick("Zoho Mail");
    expect(form.getByRole("radio", { name: /^465/ }).getAttribute("aria-checked")).toBe("true");
    await userEvent.clear(smtp);
    await userEvent.type(smtp, "smtppro.zoho.in");
    await pick("Another service");
    expect([smtp.value, imap.value]).toEqual(["smtppro.zoho.in", "imappro.zoho.com"]);
  });
});
