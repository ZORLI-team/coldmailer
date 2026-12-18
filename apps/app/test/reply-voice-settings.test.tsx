// CR-139: the workspace's reply voice on Settings: the tone guide, banned
// phrases and booking link every reply draft follows, saved as the
// `reply_voice` settings section.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { API, installNetwork, json, readyRoutes } from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
});

const VOICE = `${API}/v1/settings/reply_voice`;

function setting(value: Record<string, unknown>, version = 1) {
  return {
    setting: { section: "reply_voice", value, version, updatedAt: null, updatedBy: null },
  };
}

describe("the reply voice setting", () => {
  it("CR-139 saves the tone, banned phrases one per line, and the booking link", async () => {
    const empty = { tone: null, bannedPhrases: [], bookingLink: null };
    const network = installNetwork({
      ...readyRoutes(),
      [`GET ${VOICE}`]: () => json(200, setting(empty)),
      [`PUT ${VOICE}`]: () => json(200, setting(empty, 2)),
    });
    renderAppAt("/settings");
    const section = within(await screen.findByRole("region", { name: "Replies" }));
    expect(
      await section.findByText(
        "Not set. Reply drafts use a plain, friendly tone and offer no booking link.",
      ),
    ).toBeTruthy();
    await userEvent.click(section.getByRole("button", { name: "Edit" }));
    const sheet = within(await screen.findByRole("dialog", { name: "Reply voice" }));
    await userEvent.type(sheet.getByLabelText("Tone guide"), "Plain and warm.");
    await userEvent.type(
      sheet.getByLabelText("Banned phrases"),
      "circle back{Enter}{Enter}synergy",
    );
    await userEvent.type(sheet.getByLabelText("Booking link"), "https://cal.example/sam");
    const saved = { tone: "Plain and warm.", bannedPhrases: ["circle back", "synergy"] };
    network.routes[`GET ${VOICE}`] = () =>
      json(200, setting({ ...saved, bookingLink: "https://cal.example/sam" }, 2));
    await userEvent.click(sheet.getByRole("button", { name: "Save reply voice" }));
    await waitFor(() => {
      expect(network.sent(`PUT ${VOICE}`)[0]?.body).toEqual({
        value: { ...saved, bookingLink: "https://cal.example/sam" },
        version: 1,
      });
    });
    expect(await section.findByText("Tone set. 2 banned phrases. Booking link set.")).toBeTruthy();
  });
});
