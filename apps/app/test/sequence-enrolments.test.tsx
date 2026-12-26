// T-040: a sequence's enrolments (F-032 screens: Campaign sequence) in
// jsdom: each contact's state and why it stopped or paused (AC-F032-2,
// AC-F032-3), stopping one, enrolling a contact by hand with their time
// zone and slot values (AC-F032-1), and the empty state (CL-UI-04).
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { pickTimeZone } from "./fixtures/time-zone.ts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { installNetwork, json } from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";
import {
  ENROL,
  ENROLMENTS,
  MAILBOX_ID,
  SEQUENCE_ID,
  enrolment,
  sequenceRoutes,
} from "./fixtures/sequences.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
});

const PATH = `/sequences/${SEQUENCE_ID}`;

async function violations(): Promise<string[]> {
  const result = await axe.run(document.body, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map((violation) => violation.id);
}

describe("enrolments", () => {
  it("AC-F032-2 AC-F032-3 shows each enrolment's state and why, with its version", async () => {
    installNetwork(sequenceRoutes());
    renderAppAt(PATH);
    const table = await screen.findByRole("table", {
      name: "Contacts enrolled in this sequence",
    });
    const priya = within(within(table).getByRole("row", { name: /Priya Raman/ }));
    expect(priya.getByText("Stopped")).toBeTruthy();
    expect(priya.getByText("They replied")).toBeTruthy();
    expect(priya.getByText("2 of 3")).toBeTruthy();
    const lena = within(within(table).getByRole("row", { name: /Lena Fischer/ }));
    expect(lena.getByText("Out of office until 23 Nov 2026")).toBeTruthy();
    const rhea = within(within(table).getByRole("row", { name: /Rhea Kapoor/ }));
    expect(rhea.getByText("Completed")).toBeTruthy();
    expect(rhea.getByText("Version 1")).toBeTruthy();
    expect(rhea.getByText("2 sent")).toBeTruthy();
    expect(rhea.queryByRole("button", { name: /Stop/ })).toBeNull();
    const tom = within(within(table).getByRole("row", { name: /Tom Becker/ }));
    expect(tom.getByText("Running")).toBeTruthy();
    expect(tom.getByText("founder@example.com")).toBeTruthy();
  });

  it("AC-F032-3 stops an enrolment after asking", async () => {
    const stop = `POST https://api.test/v1/enrollments/enr_01JD0000000000000000000001/stop`;
    const network = installNetwork(
      sequenceRoutes({
        [stop]: () => json(200, enrolment({ status: "stopped", stopReason: "stopped_by_person" })),
      }),
    );
    renderAppAt(PATH);
    await userEvent.click(await screen.findByRole("button", { name: "Stop Tom Becker" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Stop the sequence for Tom Becker?",
    });
    await userEvent.click(within(dialog).getByRole("button", { name: "Stop" }));
    await waitFor(() => {
      expect(network.sent(stop)).toHaveLength(1);
    });
    expect(await screen.findByText("Stopped Tom Becker.")).toBeTruthy();
  });

  it("AC-F032-1 enrols a contact with their time zone and a value for each slot", async () => {
    const network = installNetwork(
      sequenceRoutes({ [ENROL]: () => json(201, enrolment({ stepsSent: 0 })) }),
    );
    renderAppAt(PATH);
    const form = within(await screen.findByRole("form", { name: "Enrol a contact" }));
    await userEvent.type(form.getByLabelText("Email address"), "owen@kilnandco.example");
    await userEvent.type(form.getByLabelText("Name (optional)"), "Owen Price");
    const zone = form.getByLabelText("Time zone");
    // CR-139: empty (the contact's stored zone), not the operator's own.
    expect(zone.textContent).toBe("The one stored for the contact");
    await pickTimeZone(zone, "Europe/London", "London");
    await userEvent.type(form.getByLabelText("first name"), "Owen");
    await userEvent.type(form.getByLabelText("company"), "Kiln and Co");
    await userEvent.type(
      form.getByLabelText("opener (written by AI for this contact)"),
      "Saw Kiln and Co is hiring a billing lead.",
    );
    await userEvent.click(form.getByRole("button", { name: "Enrol contact" }));
    await waitFor(() => {
      expect(network.sent(ENROL)[0]?.body).toEqual({
        email: "owen@kilnandco.example",
        name: "Owen Price",
        mailboxId: MAILBOX_ID,
        timeZone: "Europe/London",
        values: {
          data: { company: "Kiln and Co", first_name: "Owen" },
          ai: { opener: "Saw Kiln and Co is hiring a billing lead.", proof_point: null },
        },
      });
    });
    expect(await screen.findByText("Enrolled owen@kilnandco.example.")).toBeTruthy();
    expect(
      network.sent(`GET https://api.test/v1/sequences/${SEQUENCE_ID}/enrollments`).length,
    ).toBeGreaterThan(1);
  });

  it("CL-UI-04 shows no one enrolled yet", async () => {
    installNetwork(
      sequenceRoutes({
        [ENROLMENTS]: () => json(200, { items: [], next: null, nextCursor: null }),
      }),
    );
    renderAppAt(PATH);
    expect(await screen.findByRole("heading", { name: "No one is enrolled yet" })).toBeTruthy();
    expect(await violations()).toEqual([]);
  });
});
