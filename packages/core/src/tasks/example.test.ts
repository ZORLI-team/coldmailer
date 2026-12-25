import { describe, expect, it } from "vitest";
import { exampleAnswers } from "./example.ts";
import type { TaskField, TaskFieldKind } from "./form.ts";

const field = (name: string, kind: TaskFieldKind, over: Partial<TaskField> = {}): TaskField => ({
  name,
  label: name,
  kind,
  required: true,
  source: false,
  ...over,
});

describe("an example result", () => {
  it("CR-189 shows each kind of field in the form it is sent in, for a bakery's as for a studio's", () => {
    expect(
      exampleAnswers([
        field("ovens", "number", { source: true }),
        field("open_on_sunday", "yes_no"),
        field("breads", "list"),
      ]),
    ).toEqual([
      {
        name: "ovens",
        value: 1,
        source_url: "https://...",
        quote: "<words copied exactly from that page>",
      },
      { name: "open_on_sunday", value: true },
      { name: "breads", value: ["<breads>"] },
    ]);
    expect(
      exampleAnswers([
        field("size", "choice", { options: ["small", "large"] }),
        field("clients", "table", { options: ["name", "since"] }),
        field("logo", "link"),
        field("brief", "text"),
      ]).map(({ value }) => value),
    ).toEqual([
      "<one of: small, large>",
      [{ name: "<name>", since: "<since>" }],
      "https://...",
      "<brief>",
    ]);
  });
});
