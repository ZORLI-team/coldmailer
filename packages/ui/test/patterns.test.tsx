import { BRAND } from "@ce/brand";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { TextLink, Wordmark } from "../src/index.ts";
import {
  ActionCard,
  ActionCardGrid,
  CheckCards,
  ChoiceCards,
  WizardProgress,
  WizardSteps,
  type WizardStepItem,
} from "../src/patterns/index.ts";

const STEPS: readonly WizardStepItem<"a" | "b" | "c">[] = [
  { id: "a", title: "Offer", done: true, openable: true },
  { id: "b", title: "Persona", done: false, openable: true },
  { id: "c", title: "Review", done: false, optional: true, openable: false },
];
const WORDS = { optional: "optional", done: "done" };

describe("shared patterns (CR-120)", () => {
  it("CR-120 Wordmark draws the brand's name and mark, as text or a link", () => {
    render(
      <>
        <Wordmark />
        <Wordmark href="/" />
      </>,
    );
    expect(screen.getByRole("link").textContent).toBe(`${BRAND.name}${BRAND.mark}`);
    expect(document.querySelectorAll(".ce-wordmark sup")[0]?.textContent).toBe(BRAND.mark);
  });

  it("CR-120 TextLink opens other sites in a new tab and says so to screen readers", () => {
    render(
      <>
        <TextLink href="/inbox">Inbox</TextLink>
        <TextLink
          standalone
          size="label"
          href="https://example.com/"
          external
          externalHint="(opens in a new tab)"
        >
          Guide
        </TextLink>
      </>,
    );
    const inside = screen.getByRole("link", { name: "Inbox" });
    expect(inside.className).toBe("ce-link");
    expect(inside.getAttribute("target")).toBeNull();
    const external = screen.getByRole("link", { name: "Guide (opens in a new tab)" });
    expect(external.className).toBe("ce-link ce-link--standalone ui-label");
    expect(external.getAttribute("target")).toBe("_blank");
    expect(external.getAttribute("rel")).toBe("noreferrer noopener");
  });

  it("CR-120 ActionCard is a button, or the look of the link it is given", async () => {
    const onClick = vi.fn();
    render(
      <ActionCardGrid>
        <li>
          <ActionCard primary title="Open your workspace" detail="Start here." onClick={onClick} />
        </li>
        <li>
          <ActionCard asChild title="Invite your team">
            <a href="/settings" />
          </ActionCard>
        </li>
      </ActionCardGrid>,
    );
    const button = screen.getByRole("button", { name: "Open your workspace Start here." });
    expect(button.getAttribute("data-primary")).toBe("true");
    await userEvent.click(button);
    expect(onClick).toHaveBeenCalledOnce();
    const link = screen.getByRole("link", { name: "Invite your team" });
    expect(link.getAttribute("href")).toBe("/settings");
    expect(link.className).toBe("ce-action-card");
  });

  it("CR-120 WizardSteps opens done and reachable steps, never the current one or one not reached", async () => {
    const onOpen = vi.fn();
    render(<WizardSteps steps={STEPS} current="b" onOpen={onOpen} words={WORDS} />);
    await userEvent.click(screen.getByRole("button", { name: "Offer, done" }));
    expect(onOpen).toHaveBeenCalledWith("a");
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(
      screen.getByText("Persona").closest("[aria-current]")?.getAttribute("aria-current"),
    ).toBe("step");
    expect(screen.getByText("Review · optional")).toBeTruthy();
  });

  it("CR-120 WizardProgress shows where the person stands and every step under a disclosure", () => {
    render(
      <WizardProgress
        steps={STEPS}
        current="b"
        onOpen={vi.fn()}
        words={WORDS}
        text="Step 2 of 3 · Persona"
        barLabel="Campaign progress"
        allLabel="All steps"
        navLabel="Steps"
      />,
    );
    const bar = screen.getByRole("progressbar", { name: "Campaign progress" });
    expect(bar.getAttribute("aria-valuenow")).toBe("2");
    expect(bar.getAttribute("aria-valuemax")).toBe("3");
    expect(screen.getByText("Step 2 of 3 · Persona")).toBeTruthy();
  });

  it("CR-120 ChoiceCards picks one and CheckCards several, the whole card being the target", async () => {
    const onChoose = vi.fn();
    const onCheck = vi.fn();
    render(
      <>
        <ChoiceCards
          legend="Persona"
          options={[
            { value: "finance", title: "Finance lead", detail: "Owns cash flow." },
            { value: "ops", title: "Operations", disabled: true },
          ]}
          value={null}
          onChange={onChoose}
        />
        <CheckCards
          legend="Mailboxes"
          options={[{ value: "jo", title: "jo@example.com" }]}
          values={[]}
          onChange={onCheck}
        />
      </>,
    );
    await userEvent.click(screen.getByText("Owns cash flow."));
    expect(onChoose).toHaveBeenCalledWith("finance");
    expect(screen.getByRole<HTMLInputElement>("radio", { name: "Operations" }).disabled).toBe(true);
    await userEvent.click(screen.getByRole("checkbox", { name: "jo@example.com" }));
    expect(onCheck).toHaveBeenCalledWith(["jo"]);
  });
});
