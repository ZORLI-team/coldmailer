import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Button, Loading, LoadingScreen, Skeleton, Spinner } from "../src/index.ts";

// CR-136: one way to show loading and busy states, from @ce/ui.
describe("busy buttons", () => {
  it("CR-136 CR-139 a busy Button ignores presses, says aria-busy and shows a spinner before its label, and keeps focus", async () => {
    const onClick = vi.fn();
    const { rerender } = render(
      <Button variant="primary" onClick={onClick}>
        Sending reply
      </Button>,
    );
    screen.getByRole("button", { name: "Sending reply" }).focus();
    rerender(
      <Button variant="primary" busy onClick={onClick}>
        Sending reply
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Sending reply" });
    // CR-139: aria-disabled rather than disabled, so focus is not dropped to the page.
    expect(document.activeElement).toBe(button);
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(button.getAttribute("aria-busy")).toBe("true");
    expect(button.firstElementChild?.className).toBe("ce-spinner");
    expect(button.firstElementChild?.getAttribute("aria-hidden")).toBe("true");
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("CR-227 a Button that is busy and disabled keeps focus while its action runs", () => {
    const { rerender } = render(<Button>Save</Button>);
    const button = screen.getByRole<HTMLButtonElement>("button", { name: "Save" });
    button.focus();
    rerender(
      <Button busy disabled>
        Save
      </Button>,
    );
    expect(button.disabled).toBe(false);
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(document.activeElement).toBe(button);
  });

  it("CR-136 a Button that is not busy has no spinner and keeps its own disabled state", () => {
    render(
      <>
        <Button>Save</Button>
        <Button disabled>Send</Button>
      </>,
    );
    const save = screen.getByRole("button", { name: "Save" });
    expect(save.getAttribute("aria-busy")).toBeNull();
    expect(save.querySelector(".ce-spinner")).toBeNull();
    expect(save).toHaveProperty("disabled", false);
    expect(screen.getByRole("button", { name: "Send" })).toHaveProperty("disabled", true);
  });

  it("CR-136 a Button rendered as a link draws no spinner and keeps no type", () => {
    render(
      <Button asChild busy>
        <a href="/inbox">Open inbox</a>
      </Button>,
    );
    const link = screen.getByRole("link", { name: "Open inbox" });
    expect(link.querySelector(".ce-spinner")).toBeNull();
    expect(link.getAttribute("type")).toBeNull();
  });
});

describe("spinner and skeletons", () => {
  it("CR-136 a Spinner on its own is a status with its label for screen readers", () => {
    render(<Spinner label="Saving" />);
    expect(screen.getByRole("status").textContent).toBe("Saving");
  });

  it("CR-136 Skeleton shapes come from the design system's classes", () => {
    const { container } = render(
      <>
        <Skeleton />
        <Skeleton shape="line" />
        <Skeleton shape="title" />
        <Skeleton shape="row" className="extra" />
      </>,
    );
    const classes = [...container.querySelectorAll("[data-slot=skeleton]")].map((s) => s.className);
    expect(classes).toEqual([
      "ce-skeleton",
      "ce-skeleton ce-skeleton--line",
      "ce-skeleton ce-skeleton--title",
      "ce-skeleton ce-skeleton--row extra",
    ]);
  });

  it("CR-136 LoadingScreen announces its label and hides its skeleton lines", () => {
    render(<LoadingScreen label="Loading" />);
    const status = screen.getByRole("status");
    expect(status.className).toBe("ce-loading-screen");
    expect(status.textContent).toBe("Loading");
    expect(status.querySelector(".ce-loading-screen__body")?.getAttribute("aria-hidden")).toBe(
      "true",
    );
    expect(status.querySelectorAll(".ce-skeleton")).toHaveLength(3);
  });

  it("CR-138 Loading is a busy status that screen readers hear, with skeletons hidden from them", () => {
    render(<Loading label="Loading campaigns" />);
    const status = screen.getByRole("status");
    expect(status.className).toBe("ce-loading");
    expect(status.getAttribute("aria-busy")).toBe("true");
    expect(status.textContent).toBe("Loading campaigns");
    const skeletons = [...status.querySelectorAll(".ce-skeleton")];
    expect(skeletons.map((each) => each.className)).toEqual(["ce-skeleton ce-skeleton--row"]);
    expect(skeletons.every((each) => each.getAttribute("aria-hidden") === "true")).toBe(true);
  });

  it("CR-138 Loading is shaped like what is coming: a list of rows, or a page", () => {
    const shapes = (shape: "list" | "page") => {
      const { container, unmount } = render(<Loading label="Loading" shape={shape} />);
      const found = [...container.querySelectorAll(".ce-skeleton")].map((each) => each.className);
      unmount();
      return found;
    };
    const row = "ce-skeleton ce-skeleton--row";
    const line = "ce-skeleton ce-skeleton--line";
    expect(shapes("list")).toEqual([row, row, row]);
    expect(shapes("page")).toEqual(["ce-skeleton ce-skeleton--title", line, line, line]);
  });
});
