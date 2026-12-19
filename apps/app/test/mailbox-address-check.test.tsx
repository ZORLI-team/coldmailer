// CR-139: in hosted mode a new SMTP address may need the code from its check
// email. When the API answers `mailbox.address_unproven`, the SMTP step asks
// for the 6-digit code and sends the same form again with it; a wrong code
// is said; "Send a new code" sends the form without one; changing the
// details drops the code field. From a scripted network, in jsdom.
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

const SMTP = `POST ${API}/v1/mailboxes/smtp`;
const MAILBOX = {
  id: "mbx_01JD0000000000000000000001",
  address: "sam@trybrightside.example",
  displayName: null,
  provider: "smtp",
  providerAppId: null,
  visibility: "personal",
  mine: true,
  status: "connected",
  connectedAt: 1,
};

function network() {
  return installNetwork({
    ...readyRoutes(),
    [`GET ${API}/v1/mailboxes`]: () => json(200, { items: [] }),
    [`GET ${API}/v1/mailboxes/connect-options`]: () =>
      json(200, {
        apps: [],
        available: { google: false, smtp: true },
        smtpPorts: [465, 587],
        imapPorts: [993],
      }),
    [SMTP]: () => apiError(409, "mailbox.address_unproven", { codeMinutes: 30 }),
  });
}

async function fillForm() {
  renderAppAt("/mailboxes/connect?provider=smtp");
  const form = await screen.findByRole("form", { name: "Connect with SMTP and IMAP" });
  await userEvent.type(within(form).getByLabelText("Email address"), "sam@trybrightside.example");
  await userEvent.type(within(form).getByLabelText("App password"), "fake-app-password");
  await userEvent.type(within(form).getByLabelText("SMTP server"), "smtp.fastmail.com");
  await userEvent.type(within(form).getByLabelText("IMAP server"), "imap.fastmail.com");
  await userEvent.click(screen.getByRole("button", { name: "Test and connect" }));
  return form;
}

describe("the check email's code (hosted mode)", () => {
  it("CR-139 asks for the code when the check email was not found, then connects with it", async () => {
    const net = network();
    const form = await fillForm();
    const code = await within(form).findByLabelText("6-digit code");
    expect(within(form).getByText(/sent a check email to sam@trybrightside.example/)).toBeTruthy();
    expect(within(form).getByText(/works for 30 minutes/)).toBeTruthy();
    expect(within(form).queryByRole("alert")).toBeNull();
    const results = await axe.run(document.body, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] },
      rules: { "color-contrast": { enabled: false } },
    });
    expect(results.violations.map((violation) => violation.id)).toEqual([]);

    net.routes[SMTP] = () => apiError(422, "mailbox.code_invalid", { attemptsLeft: 4 });
    await userEvent.type(code, "12a3456");
    expect((code as HTMLInputElement).value).toBe("123456");
    await userEvent.click(screen.getByRole("button", { name: "Connect with this code" }));
    expect(await within(form).findByText(/That code is wrong or has expired/)).toBeTruthy();
    expect(net.sent(SMTP)[1]?.body).toMatchObject({ verificationCode: "123456" });

    net.routes[SMTP] = () => json(201, { mailbox: MAILBOX, reconnected: false });
    net.routes[`GET ${API}/v1/mailboxes`] = () => json(200, { items: [MAILBOX] });
    await userEvent.clear(within(form).getByLabelText("6-digit code"));
    await userEvent.type(within(form).getByLabelText("6-digit code"), "482913");
    await userEvent.click(screen.getByRole("button", { name: "Connect with this code" }));
    await screen.findByRole("heading", {
      level: 1,
      name: "sam@trybrightside.example is connected",
    });
    expect(net.sent(SMTP)[2]?.body).toMatchObject({
      address: "sam@trybrightside.example",
      verificationCode: "482913",
    });
  });

  it("CR-139 Send a new code sends the form without one, and other details drop the code", async () => {
    const net = network();
    const form = await fillForm();
    await within(form).findByLabelText("6-digit code");
    await userEvent.click(within(form).getByRole("button", { name: "Send a new code" }));
    await waitFor(() => {
      expect(net.sent(SMTP)).toHaveLength(2);
    });
    expect(net.sent(SMTP)[1]?.body).not.toHaveProperty("verificationCode");

    await userEvent.type(within(form).getByLabelText("Email address"), "x");
    expect(within(form).queryByLabelText("6-digit code")).toBeNull();
    expect(screen.getByRole("button", { name: "Test and connect" })).toBeTruthy();
  });
});
