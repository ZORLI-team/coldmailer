// CR-139: Settings shows Data and privacy to people who hold `data.export`:
// the latest export with Export and Download, and Delete a person, which asks
// twice (the sheet, then a confirmation) before it erases anyone.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { access } from "./fixtures/attributes.ts";
import { API, apiError, installNetwork, json, readyRoutes } from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

const ACCESS = `GET ${API}/v1/auth/access`;
const EXPORTS = `${API}/v1/exports`;
const fileAt = (file: number) => `GET ${API}/v1/exports/evt_1/file?file=${String(file)}`;
const FILE = fileAt(1);
const DELETE = `POST ${API}/v1/people/delete`;

const READY = {
  id: "evt_1",
  status: "ready",
  requestedBy: "u1",
  requestedAt: Date.UTC(2026, 11, 1),
  completedAt: Date.UTC(2026, 11, 1),
  tables: 80,
  rows: 1200,
  bytes: 3 * 1024 * 1024,
  files: 1,
  failureCode: null,
  file: "ready",
};

const DELETED = {
  contacts: 1,
  addresses: 2,
  suppressed: 2,
  threads: 1,
  messages: 4,
  drafts: 1,
  enrollments: 1,
  trackingEvents: 0,
  webhookDeliveries: 0,
  personaConversations: 0,
  pages: 0,
};

beforeEach(() => {
  resetSdk();
  Object.assign(URL, { createObjectURL: () => "blob:export", revokeObjectURL: () => undefined });
});

async function dataSection() {
  return within(await screen.findByRole("region", { name: "Data and privacy" }));
}

describe("the data and privacy settings", () => {
  it("CR-139 lists the latest export, asks for a new one and downloads the ready one", async () => {
    const network = installNetwork({
      ...readyRoutes(),
      [ACCESS]: access(["data.export"]),
      [`GET ${EXPORTS}`]: () => json(200, { items: [READY] }),
      [`POST ${EXPORTS}`]: () => json(202, { ...READY, id: "evt_2", status: "pending" }),
      [FILE]: () => new Response("zip", { status: 200 }),
    });
    renderAppAt("/settings");
    const section = await dataSection();
    expect(await section.findByText(/1,200 rows, 3 MB/)).toBeTruthy();
    await userEvent.click(section.getByRole("button", { name: "Download" }));
    await waitFor(() => {
      expect(network.sent(FILE)).toHaveLength(1);
    });
    await userEvent.click(section.getByRole("button", { name: "Export" }));
    await waitFor(() => {
      expect(network.sent(`POST ${EXPORTS}`)).toHaveLength(1);
    });
  });

  it("CR-234 downloads each file of a large export, and goes on with the one that failed", async () => {
    const zip = () => new Response("zip", { status: 200 });
    const network = installNetwork({
      ...readyRoutes(),
      [ACCESS]: access(["data.export"]),
      [`GET ${EXPORTS}`]: () => json(200, { items: [{ ...READY, files: 3 }] }),
      [fileAt(1)]: zip,
      [fileAt(2)]: () => apiError(500, "internal.unexpected"),
      [fileAt(3)]: zip,
    });
    renderAppAt("/settings");
    const section = await dataSection();
    expect(await section.findByText(/3 MB in 3 files\. Unpack them into one folder/)).toBeTruthy();
    const button = section.getByRole("button", { name: "Download 3 files" });
    await userEvent.click(button);
    await section.findByRole("alert");
    expect(network.sent(fileAt(3))).toHaveLength(0);
    network.routes[fileAt(2)] = zip;
    await userEvent.click(button);
    await waitFor(() => {
      expect(network.sent(fileAt(3))).toHaveLength(1);
    });
    expect(network.sent(fileAt(1))).toHaveLength(1);
  });

  it("CR-234 says how far a large export is", async () => {
    installNetwork({
      ...readyRoutes(),
      [ACCESS]: access(["data.export"]),
      [`GET ${EXPORTS}`]: () =>
        json(200, { items: [{ ...READY, status: "pending", files: 2, file: null }] }),
    });
    renderAppAt("/settings");
    const section = await dataSection();
    expect(await section.findByText(/Done so far: 2/)).toBeTruthy();
  });

  it("CR-223 says whose an export is, and that a deleted one is gone, instead of a download that fails", async () => {
    const latest = { ...READY, file: "not_yours" };
    installNetwork({
      ...readyRoutes(),
      [ACCESS]: access(["data.export"]),
      [`GET ${EXPORTS}`]: () => json(200, { items: [latest] }),
    });
    const { unmount } = renderAppAt("/settings");
    let section = await dataSection();
    expect(await section.findByText(/Only they can download that file/)).toBeTruthy();
    expect(section.queryByRole("button", { name: "Download" })).toBeNull();
    unmount();
    latest.file = "gone";
    renderAppAt("/settings");
    section = await dataSection();
    expect(await section.findByText(/The file of the last export was deleted/)).toBeTruthy();
    expect(section.queryByRole("button", { name: "Download" })).toBeNull();
  });

  it("CR-139 deletes a person only after the confirmation", async () => {
    const network = installNetwork({
      ...readyRoutes(),
      [ACCESS]: access(["data.export"]),
      [`GET ${EXPORTS}`]: () => json(200, { items: [] }),
      [DELETE]: () => json(200, DELETED),
    });
    renderAppAt("/settings");
    const section = await dataSection();
    expect(await section.findByText(/No export yet/)).toBeTruthy();
    await userEvent.click(section.getByRole("button", { name: "Delete a person" }));
    const sheet = within(await screen.findByRole("dialog", { name: "Delete a person" }));
    await userEvent.type(sheet.getByLabelText(/Their email address/), "pat@example.com");
    await userEvent.click(sheet.getByRole("button", { name: "Delete…" }));
    const confirm = within(
      await screen.findByRole("dialog", { name: "Delete pat@example.com everywhere?" }),
    );
    expect(network.sent(DELETE)).toHaveLength(0);
    await userEvent.click(confirm.getByRole("button", { name: "Delete everywhere" }));
    await waitFor(() => {
      expect(network.sent(DELETE)[0]?.body).toEqual({
        email: "pat@example.com",
        researchPages: false,
      });
    });
  });

  it("CR-139 says when the person is not in the workspace", async () => {
    installNetwork({
      ...readyRoutes(),
      [ACCESS]: access(["data.export"]),
      [`GET ${EXPORTS}`]: () => json(200, { items: [] }),
      [DELETE]: () => apiError(404, "data_rights.person_not_found"),
    });
    renderAppAt("/settings");
    const section = await dataSection();
    await userEvent.click(await section.findByRole("button", { name: "Delete a person" }));
    const sheet = within(await screen.findByRole("dialog", { name: "Delete a person" }));
    await userEvent.type(sheet.getByLabelText(/Their email address/), "nobody@example.com");
    await userEvent.click(sheet.getByRole("button", { name: "Delete…" }));
    await userEvent.click(
      within(
        await screen.findByRole("dialog", { name: "Delete nobody@example.com everywhere?" }),
      ).getByRole("button", {
        name: "Delete everywhere",
      }),
    );
    expect(await sheet.findByText("No one in this workspace has that address.")).toBeTruthy();
  });

  it("CR-139 is hidden from people without data.export", async () => {
    installNetwork({ ...readyRoutes(), [ACCESS]: access(["settings.update"]) });
    renderAppAt("/settings");
    await screen.findByRole("region", { name: "Sending" });
    expect(screen.queryByRole("region", { name: "Data and privacy" })).toBeNull();
  });
});
