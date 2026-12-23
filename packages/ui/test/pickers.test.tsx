import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { Field } from "../src/index.ts";
import { Combobox, TagInput, matchOption, type TagInputProps } from "../src/patterns/index.ts";

const ZONES = [
  { value: "Europe/London", label: "London", detail: "GMT", keywords: ["United Kingdom"] },
  { value: "Asia/Kolkata", label: "Kolkata", keywords: ["India"] },
  { value: "America/Sao_Paulo", label: "São Paulo", keywords: ["Brazil"] },
];

function Zone({ start = "", onPick }: { start?: string; onPick?: (value: string) => void }) {
  const [value, setValue] = useState(start);
  return (
    <Field label="Time zone" hint="Theirs, not yours.">
      {(control) => (
        <Combobox
          {...control}
          options={() => ZONES}
          value={value}
          valueLabel={ZONES.find((zone) => zone.value === value)?.label ?? value}
          onValueChange={(next) => {
            setValue(next);
            onPick?.(next);
          }}
          placeholder="Choose a time zone"
          searchLabel="Search time zones"
          emptyText="No time zone matches."
          clearLabel="Not known"
        />
      )}
    </Field>
  );
}

describe("CR-174 Combobox", () => {
  it("CR-174 finds an option by another of its words, picks it by keyboard and gives focus back", async () => {
    const onPick = vi.fn();
    render(<Zone onPick={onPick} />);
    const trigger = screen.getByRole("combobox", { name: "Time zone" });
    expect(trigger.textContent).toBe("Choose a time zone");
    expect(trigger.getAttribute("aria-describedby")).toMatch(/hint/);
    await userEvent.click(trigger);
    const list = within(await screen.findByRole("dialog", { name: "Search time zones" }));
    await userEvent.type(list.getByRole("combobox"), "india");
    expect(list.getAllByRole("option").map((each) => each.textContent)).toEqual(["Kolkata"]);
    await userEvent.keyboard("{Enter}");
    expect(onPick).toHaveBeenCalledWith("Asia/Kolkata");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(trigger.textContent).toBe("Kolkata");
    expect(document.activeElement).toBe(trigger);
  });

  it("CR-174 says when nothing matches, and clears the choice", async () => {
    const onPick = vi.fn();
    render(<Zone start="Europe/London" onPick={onPick} />);
    await userEvent.click(screen.getByRole("combobox", { name: "Time zone" }));
    const search = within(await screen.findByRole("dialog")).getByRole("combobox");
    await userEvent.type(search, "atlantis");
    expect(screen.getByText("No time zone matches.")).toBeTruthy();
    await userEvent.clear(search);
    await userEvent.click(screen.getByRole("option", { name: "Not known" }));
    expect(onPick).toHaveBeenCalledWith("");
  });

  it("CR-174 matches every word typed, accents aside, a word's start first", () => {
    expect(matchOption("", "sao paulo", ["São Paulo", "America/Sao_Paulo"])).toBe(1);
    // The value counts only when typed like one.
    expect(matchOption("Europe/London", "europe/lon", ["London"])).toBe(1);
    expect(matchOption("Indian/Mauritius", "india", ["Mauritius"])).toBe(0);
    expect(matchOption("", "ondon", ["London"])).toBe(0.5);
    expect(matchOption("", "london india", ["London"])).toBe(0);
  });
});

function Tags(props: Partial<TagInputProps> & { start?: readonly string[] }) {
  const [values, setValues] = useState(props.start ?? []);
  return (
    <>
      <TagInput
        aria-label="Job titles"
        suggestions={["Founder", "Head of Finance", "Finance Manager"]}
        removeLabel={(value) => `Remove ${value}`}
        addLabel={(text) => `Add ${text}`}
        suggestionsLabel="Suggested titles"
        {...props}
        values={values}
        onChange={setValues}
      />
      <output>{values.join("|")}</output>
    </>
  );
}
const shown = () => screen.getByRole("status").textContent;
const field = () => screen.getByRole("combobox", { name: "Job titles" });

describe("CR-174 TagInput", () => {
  it("CR-174 adds typed text and picked suggestions, once each, and removes them", async () => {
    render(<Tags />);
    await userEvent.type(field(), "founder{Enter}");
    // The suggestion's own spelling.
    expect(shown()).toBe("Founder");
    await userEvent.type(field(), "FOUNDER{Enter}Studio owner{Enter}");
    expect(shown()).toBe("Founder|Studio owner");
    await userEvent.type(field(), "fin");
    await userEvent.click(screen.getByRole("option", { name: "Finance Manager" }));
    expect(shown()).toBe("Founder|Studio owner|Finance Manager");
    await userEvent.type(field(), "head{ArrowDown}{Enter}");
    expect(shown()).toBe("Founder|Studio owner|Finance Manager|Head of Finance");
    await userEvent.click(screen.getByRole("button", { name: "Remove Studio owner" }));
    await userEvent.type(field(), "{Backspace}");
    expect(shown()).toBe("Founder|Finance Manager");
  });

  it("CR-174 keeps what was typed when the field is left, and splits pasted lines", async () => {
    render(<Tags />);
    await userEvent.type(field(), "Controller");
    await userEvent.tab();
    expect(shown()).toBe("Controller");
    fireEvent.paste(field(), { clipboardData: { getData: () => "Owner\nDirector, Finance\n" } });
    expect(shown()).toBe("Controller|Owner|Director, Finance");
  });

  it("CR-174 Escape closes the suggestions only, and a full list takes no more", async () => {
    const outside = vi.fn();
    render(
      <div onKeyDown={outside}>
        <Tags start={["A"]} maxItems={2} />
      </div>,
    );
    await userEvent.click(field());
    expect(screen.getByRole("listbox", { name: "Suggested titles" })).toBeTruthy();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(outside).not.toHaveBeenCalled();
    await userEvent.type(field(), "B{Enter}C{Enter}");
    expect(shown()).toBe("A|B");
  });
});
