import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  BarList,
  Board,
  BoardCard,
  BoardColumn,
  ChartBar,
  ColumnChart,
  scaleTop,
  ShareBar,
  Timeline,
  type TimelineMark,
} from "../src/views/index.ts";

// CR-206: charts, the board and the timeline, one component each from @ce/ui/views.
const format = (value: number) => value.toLocaleString("en-GB");
const fills = (container: HTMLElement, selector: string, property: "width" | "height") =>
  [...container.querySelectorAll<HTMLElement>(selector)].map((mark) => [
    mark.dataset["tone"],
    mark.style[property],
  ]);

describe("charts", () => {
  it("CR-206 the scale ends on a round number that halves to a whole one", () => {
    expect([0, 1, 2, 3, 5, 7, 11, 21, 41, 180, 1240].map(scaleTop)).toEqual([
      2, 2, 2, 4, 10, 10, 20, 40, 50, 200, 2000,
    ]);
  });

  it("CR-206 a column chart stacks its series on one scale and holds the same numbers as a table", () => {
    const { container } = render(
      <ColumnChart
        label="Replies each day"
        columnsLabel="Day"
        series={[
          { name: "Positive", tone: "strong" },
          { name: "Other", tone: "medium" },
        ]}
        columns={[
          { key: "a", label: "4 May", tick: "4 May", values: [1, 3] },
          { key: "b", label: "5 May", values: [0, 2] },
        ]}
        format={format}
      />,
    );
    expect(fills(container, ".ce-column-chart__stack > span", "height")).toEqual([
      ["strong", "25%"],
      ["medium", "75%"],
      ["medium", "50%"],
    ]);
    const legend = [...container.querySelectorAll(".ce-column-chart__legend li")];
    expect(legend.map((each) => each.textContent)).toEqual(["Positive1", "Other5"]);
    const table = screen.getByRole("table", { name: "Replies each day" });
    expect(within(table).getByRole("row", { name: "4 May 1 3" })).toBeTruthy();
    // A table cannot be made shorter than its rows, so a hidden box holds it.
    expect(table.parentElement?.className).toBe("ce-sr-only");
  });

  it("CR-206 bars share one scale, and a small value still shows", () => {
    const { container } = render(
      <BarList
        label="How far people came"
        items={[
          { key: "a", name: "Contacted", value: 1000, text: "1,000", tone: "muted" },
          { key: "b", name: "Replied", value: 2, text: "2" },
        ]}
      />,
    );
    expect(fills(container, ".ce-chart-bar > span", "width")).toEqual([
      ["muted", "100%"],
      ["strong", "1%"],
    ]);
    const items = within(screen.getByRole("list", { name: "How far people came" }));
    expect(items.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "Contacted1,000",
      "Replied2",
    ]);
  });

  it("CR-206 nothing to compare draws an empty bar, and a share bar leaves out empty parts", () => {
    const { container } = render(
      <>
        <ChartBar value={0} max={0} />
        <ShareBar
          parts={[
            { key: "a", count: 3, tone: "positive" },
            { key: "b", count: 0, tone: "critical" },
          ]}
        />
      </>,
    );
    expect(fills(container, ".ce-chart-bar > span", "width")).toEqual([["strong", "0%"]]);
    expect(container.querySelectorAll(".ce-share-bar > span")).toHaveLength(1);
  });
});

describe("the board", () => {
  it("CR-206 names each column with its count, and a card is one link that says if it is open", () => {
    render(
      <Board aria-label="Tasks">
        <BoardColumn title="Waiting" tone="neutral" count="12" foot={<a href="#rest">The rest</a>}>
          <ul>
            <li>
              <BoardCard
                asChild
                title="Read their site"
                sub="Next"
                meta="High"
                chips="Late"
                current
              >
                <a href="#task" />
              </BoardCard>
            </li>
          </ul>
        </BoardColumn>
        <BoardColumn title="Done" tone="positive">
          <p>Nothing yet</p>
        </BoardColumn>
      </Board>,
    );
    const waiting = within(
      within(screen.getByRole("group", { name: "Tasks" })).getByRole("region", { name: "Waiting" }),
    );
    expect(waiting.getByRole("heading", { level: 2 }).textContent).toBe("Waiting12");
    const card = waiting.getByRole("link", { name: /Read their site/ });
    expect(card.getAttribute("href")).toBe("#task");
    expect(card.getAttribute("aria-current")).toBe("true");
    expect(card.textContent).toBe("Read their siteNextLateHigh");
    expect(waiting.getByRole("link", { name: "The rest" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Done" })).toBeTruthy();
  });
});

describe("the timeline", () => {
  const days = ["Mon", "Tue", "Wed", "Thu"].map((weekday, at) => ({
    key: weekday,
    weekday,
    label: `${String(at + 4)} May`,
    today: at === 1,
    weekend: at === 3,
  }));
  const mark = (day: number, text: string): TimelineMark => ({
    day,
    text,
    state: "later",
    label: `Email ${text}`,
  });
  const lines = (marks: TimelineMark[]) => {
    const { container, unmount } = render(
      <Timeline
        label="Emails"
        rowsLabel="Person"
        todayLabel="Today"
        days={days}
        groups={[{ key: "g", name: "Studios", rows: [{ key: "r", name: "Tom", marks }] }]}
      />,
    );
    const found = [...container.querySelectorAll("td")].map((cell) => cell.dataset["line"]);
    unmount();
    return found;
  };

  it("CR-206 a row's line runs from its first mark to its last, also past the days shown", () => {
    expect(lines([mark(0, "1"), mark(2, "2")])).toEqual(["start", "through", "end", undefined]);
    expect(lines([mark(-3, "1"), mark(9, "2")])).toEqual([
      "through",
      "through",
      "through",
      "through",
    ]);
    expect(lines([mark(1, "1")])).toEqual([undefined, undefined, undefined, undefined]);
  });

  it("CR-206 is a table a keyboard can scroll, with today named and every mark in words", () => {
    render(
      <Timeline
        label="Emails"
        rowsLabel="Person"
        todayLabel="Today"
        days={days}
        groups={[
          {
            key: "g",
            name: "Studios",
            rows: [{ key: "r", name: "Tom", detail: "Email 1 next", marks: [mark(1, "1")] }],
          },
        ]}
      />,
    );
    expect(screen.getByRole("region", { name: "Emails" }).tabIndex).toBe(0);
    expect(screen.getByRole("columnheader", { name: "Today 5 May" })).toBeTruthy();
    expect(screen.getByRole("rowheader", { name: "Studios" })).toBeTruthy();
    const row = within(screen.getByRole("row", { name: /^Tom/ }));
    expect(row.getAllByRole("cell").map((cell) => cell.textContent)).toEqual([
      "",
      "1Email 1",
      "",
      "",
    ]);
  });
});
