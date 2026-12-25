// CR-206: the Schedule screen: a row for each person with the emails that
// left and those to come, a chart of how many go each day, two weeks at a
// time, and a list by day on a phone. From a scripted network.
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { PEOPLE_PAGE_SIZE } from "@ce/core/constants";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { formatMoment } from "../src/lib/format.ts";
import { PHONE_QUERY } from "../src/components/layout/viewport.ts";
import {
  dayOf,
  daysShown,
  inView,
  loadOf,
  placed,
} from "../src/routes/schedule/components/days.ts";
import { parseScheduleSearch } from "../src/routes/schedule/components/search-params.ts";
import { apiError, installNetwork } from "./fixtures/fake-api.ts";
import { currentPath, renderAppAt } from "./fixtures/render-app.tsx";
import { SCHEDULE, scheduledPerson, scheduleRoutes } from "./fixtures/schedule.ts";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

for (const name of ["setPointerCapture", "releasePointerCapture", "hasPointerCapture"] as const)
  Object.defineProperty(Element.prototype, name, { value: () => false });

const standIn = window.matchMedia.bind(window);

beforeEach(() => {
  resetSdk();
});

afterEach(() => {
  window.matchMedia = standIn;
});

/** Noon, `days` from today. */
function noon(days: number): number {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, 12).getTime();
}

const tom = scheduledPerson({
  emails: [
    { step: 1, state: "sent", at: noon(-2) },
    { step: 2, state: "due", at: noon(0) },
    { step: 3, state: "planned", at: noon(4) },
  ],
});
const lena = scheduledPerson({
  enrollmentId: "enr_2",
  campaignId: "cmp_2",
  campaignName: "Agencies",
  name: null,
  email: "lena@lumen.example",
  emails: [{ step: 1, state: "held", at: null }],
});

async function violations(): Promise<string[]> {
  const result = await axe.run(document.body, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map((violation) => violation.id);
}

const timeline = () => screen.findByRole("region", { name: "Each person's emails, day by day" });

describe("the days of the schedule (CR-206)", () => {
  it("CR-206 shows two weeks from a little before today, and moves by a week", () => {
    const days = daysShown(0, noon(0));
    expect(days).toHaveLength(14);
    expect(days.findIndex((day) => day.today === true)).toBe(3);
    expect(daysShown(1, noon(0))[0]?.key).toBe(days[7]?.key);
    expect(daysShown(4, noon(0)).some((day) => day.today === true)).toBe(false);
  });

  it("CR-206 puts each email on its day, a held one on today, and counts what is still to go", () => {
    const first = daysShown(0, noon(0))[0]?.start ?? 0;
    expect(dayOf(noon(0), first)).toBe(3);
    const toms = placed(tom, first, noon(0));
    expect(toms.map((email) => email.day)).toEqual([1, 3, 7]);
    const lenas = placed(lena, first, noon(0));
    expect(lenas.map((email) => email.day)).toEqual([3]);
    const load = loadOf([toms, lenas]);
    expect(load[1]).toEqual({ first: 0, followUps: 0 });
    expect(load[3]).toEqual({ first: 1, followUps: 1 });
    expect(load[7]).toEqual({ first: 0, followUps: 1 });
  });

  it("CR-206 keeps a person whose line crosses the days shown, and leaves out the others", () => {
    const at = (...days: number[]) =>
      days.map((day, index) => ({ step: index + 1, state: "planned" as const, at: 0, day }));
    expect(inView(at(-3, 20))).toBe(true);
    expect(inView(at(-5, -1))).toBe(false);
    expect(inView(at(14))).toBe(false);
  });

  it("CR-206 leaves out what is not ours in the address", () => {
    expect(parseScheduleSearch({ week: "2", campaign: "cmp_1" })).toEqual({
      week: 2,
      campaign: "cmp_1",
    });
    expect(parseScheduleSearch({ week: "soon", campaign: "x" })).toEqual({});
  });
});

describe("the Schedule screen (CR-206)", () => {
  it("CR-206 has a row for each person in their campaign, every mark in words", async () => {
    installNetwork(scheduleRoutes([tom, lena]));
    renderAppAt("/schedule");
    const table = within(await timeline());
    const row = within(table.getByRole("row", { name: /Tom Becker/ }));
    expect(row.getByText(`Email 1, sent ${formatMoment(noon(-2))}`)).toBeTruthy();
    expect(row.getByText(`Email 2, should go about ${formatMoment(noon(0))}`)).toBeTruthy();
    expect(row.getByText(`Email 3, planned from ${formatMoment(noon(4))}`)).toBeTruthy();
    expect(row.getByText(`Email 2 about ${formatMoment(noon(0))}`)).toBeTruthy();
    expect(row.getByRole("link", { name: "Tom Becker" }).getAttribute("href")).toBe(
      "/people?q=tom%40copperleaf.example",
    );
    expect(table.getByText("Email 1, held until it can be sent")).toBeTruthy();
    expect(table.getByRole("rowheader", { name: "Agencies" })).toBeTruthy();
    expect(table.getByRole("columnheader", { name: /^Today/ })).toBeTruthy();
    const chart = within(screen.getByRole("table", { name: "Emails to go each day" }));
    expect(chart.getAllByRole("row")).toHaveLength(15);
    expect(await violations()).toEqual([]);
  });

  it("CR-206 the days and the campaign are in the address", async () => {
    installNetwork(scheduleRoutes([tom, lena]));
    renderAppAt("/schedule");
    await timeline();
    await userEvent.click(screen.getByRole("combobox", { name: "Campaign" }));
    await userEvent.click(await screen.findByRole("option", { name: "Agencies" }));
    expect(screen.queryByRole("link", { name: "Tom Becker" })).toBeNull();
    expect(currentPath()).toBe("/schedule?campaign=cmp_2");
    await userEvent.click(screen.getByRole("button", { name: "Later" }));
    expect(await screen.findByText("Nothing in these two weeks")).toBeTruthy();
    expect(currentPath()).toContain("week=1");
    await userEvent.click(screen.getByRole("button", { name: "Today" }));
    expect(await screen.findByRole("link", { name: "lena@lumen.example" })).toBeTruthy();
    expect(currentPath()).toBe("/schedule?campaign=cmp_2");
  });

  it("CR-206 on a phone, lists the same emails under their days", async () => {
    window.matchMedia = (query: string) =>
      ({
        matches: query === PHONE_QUERY,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }) as unknown as MediaQueryList;
    installNetwork(scheduleRoutes([tom, lena]));
    renderAppAt("/schedule");
    const today = within(await screen.findByRole("region", { name: /^Today/ }));
    expect(today.getByText("2 emails")).toBeTruthy();
    expect(today.getByRole("link", { name: "Tom Becker" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Each person's emails, day by day" })).toBeNull();
    expect(await violations()).toEqual([]);
  });

  it("CR-206 shows a long list a page at a time", async () => {
    const people = Array.from({ length: PEOPLE_PAGE_SIZE + 1 }, (_, index) => ({
      ...tom,
      enrollmentId: `enr_${String(index)}`,
      name: `Person ${String(index)}`,
    }));
    installNetwork(scheduleRoutes(people));
    renderAppAt("/schedule");
    await timeline();
    const last = `Person ${String(PEOPLE_PAGE_SIZE)}`;
    expect(screen.queryByText(last)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Show more people" }));
    expect(screen.getByText(last)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Show more people" })).toBeNull();
  });

  it("CR-206 says when sending is paused, when people are missing, when nothing is planned and when it cannot be read", async () => {
    installNetwork(scheduleRoutes([tom], { paused: true, complete: false }));
    const first = renderAppAt("/schedule");
    expect(await screen.findByText("All sending is paused.")).toBeTruthy();
    expect(screen.getByText(/so some are missing here/)).toBeTruthy();
    first.unmount();
    installNetwork(scheduleRoutes([]));
    const second = renderAppAt("/schedule");
    expect(await screen.findByText("No emails are planned")).toBeTruthy();
    const main = within(screen.getByRole("main"));
    expect(main.getByRole("link", { name: "Open Review" }).getAttribute("href")).toBe("/review");
    second.unmount();
    installNetwork({ ...scheduleRoutes([]), [SCHEDULE]: () => apiError(500, "internal.error") });
    renderAppAt("/schedule");
    expect(await screen.findByText("That did not work.")).toBeTruthy();
  });
});
