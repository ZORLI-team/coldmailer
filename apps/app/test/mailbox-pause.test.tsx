// CR-168: pausing a mailbox by hand on the Mailboxes screen, and resuming it.
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { API, installNetwork, json, readyRoutes } from "./fixtures/fake-api.ts";
import { mailbox, sending } from "./fixtures/mailbox-health.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";
import { LIST as DOMAINS, list } from "./fixtures/sending-domains.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
});

const HEALTH = `GET ${API}/v1/mailboxes/health`;

describe("pausing a mailbox", () => {
  it("CR-168 pauses a mailbox, and one a person paused resumes without a bounce warning", async () => {
    const SAM = "sam@trybrightside.example";
    const pause = `POST ${API}/v1/mailboxes/${mailbox().id}/pause`;
    const resume = `POST ${API}/v1/mailboxes/${mailbox().id}/resume`;
    const byPerson = mailbox({
      sending: sending({ paused: true, pausedAt: 1, pauseReason: "manual" }),
    });
    let current = mailbox();
    const network = installNetwork({
      ...readyRoutes(),
      [DOMAINS]: () => json(200, list()),
      [HEALTH]: () => json(200, { items: [current] }),
      [pause]: () => {
        current = byPerson;
        return json(200, { mailbox: byPerson });
      },
      [resume]: () => {
        current = mailbox();
        return json(200, { mailbox: current });
      },
    });
    renderAppAt("/mailboxes");
    const table = () =>
      screen.findByRole("table", { name: "Mailboxes, their sends today and their health" });
    const row = async () => within(await table()).getByRole("row", { name: new RegExp(SAM) });
    await userEvent.click(
      within(await row()).getByRole("button", { name: `Pause sending from ${SAM}` }),
    );
    const resumeButton = await screen.findByRole("button", { name: `Resume sending from ${SAM}` });
    expect(network.sent(pause)).toHaveLength(1);
    expect(within(await row()).getByText("Paused")).toBeTruthy();
    expect(screen.queryByText(`${SAM} is paused for bounces.`)).toBeNull();
    await userEvent.click(resumeButton);
    expect(await screen.findByText(`Sending resumed from ${SAM}.`)).toBeTruthy();
  });
});
