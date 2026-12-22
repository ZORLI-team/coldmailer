import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  Button,
  Evidence,
  EvidenceRef,
  Field,
  FilterPill,
  Input,
  Letter,
  LetterSlot,
  Nav,
  NavItem,
  TableHead,
  Notice,
  StatusChip,
} from "../src/index.ts";

describe("documented variants", () => {
  it("AC-F014-3 Button has primary, secondary, quiet, add and caution, in sm, md and lg", () => {
    render(
      <>
        <Button variant="primary">Approve and enrol</Button>
        <Button>Edit draft</Button>
        <Button variant="quiet">Snooze</Button>
        <Button variant="add">Add a step</Button>
        <Button variant="caution" size="sm">
          Reconnect
        </Button>
        <Button size="lg">Deploy</Button>
        <Button asChild>
          <a href="/inbox">Open inbox</a>
        </Button>
      </>,
    );
    const cls = (name: string) => screen.getByRole("button", { name }).className;
    expect(cls("Approve and enrol")).toBe("ce-btn ce-btn--primary");
    expect(cls("Edit draft")).toBe("ce-btn");
    expect(cls("Snooze")).toBe("ce-btn ce-btn--quiet");
    expect(cls("Add a step")).toBe("ce-btn ce-btn--add");
    expect(cls("Reconnect")).toBe("ce-btn ce-btn--caution ce-btn--sm");
    expect(cls("Deploy")).toBe("ce-btn ce-btn--lg");
    expect(screen.getByRole("button", { name: "Edit draft" }).getAttribute("type")).toBe("button");
    expect(screen.getByRole("link", { name: "Open inbox" }).className).toBe("ce-btn");
  });

  it("AC-F014-3 Field labels its control and wires the hint and error", () => {
    render(
      <>
        <Field label="Mailbox address" hint="The address prospects see.">
          <Input />
        </Field>
        <Field label="SMTP port" error="Port 25 is blocked. Use 465 or 587.">
          <Input />
        </Field>
        <Field label="Sender">{(control) => <button type="button" {...control} />}</Field>
      </>,
    );
    const address = screen.getByLabelText("Mailbox address");
    expect(address.className).toBe("ce-input");
    expect(screen.getByText("The address prospects see.").id).toBe(
      address.getAttribute("aria-describedby"),
    );
    const port = screen.getByLabelText("SMTP port");
    expect(port.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText(/Port 25 is blocked/).className).toBe("ce-field__error");
    expect(screen.getByLabelText("Sender").tagName).toBe("BUTTON");
  });

  it("AC-F014-3 StatusChip has the six tones and the quiet style", () => {
    const tones = ["positive", "accent", "waiting", "caution", "critical"] as const;
    render(
      <>
        {tones.map((tone) => (
          <StatusChip key={tone} tone={tone}>
            {tone}
          </StatusChip>
        ))}
        <StatusChip quiet>neutral</StatusChip>
      </>,
    );
    for (const tone of tones)
      expect(screen.getByText(tone).className).toBe(`ce-chip ce-chip--${tone}`);
    expect(screen.getByText("neutral").className).toBe("ce-chip ce-chip--quiet");
  });

  it("AC-F014-3 FilterPill shows pressed state and a count only when there is one", async () => {
    const onClick = vi.fn();
    render(
      <>
        <FilterPill pressed count={6} onClick={onClick}>
          Needs reply
        </FilterPill>
        <FilterPill pressed={false} count={0}>
          Not now
        </FilterPill>
      </>,
    );
    const pressed = screen.getByRole("button", { name: "Needs reply 6" });
    expect(pressed.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Not now" }).getAttribute("aria-pressed")).toBe(
      "false",
    );
    await userEvent.click(pressed);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("CR-150 NavItem reads out what its count means, and a nameless column header keeps its name as text", () => {
    render(
      <>
        <NavItem href="/inbox" icon="inbox" label="Inbox" count={4} countLabel="4 to answer" />
        <table>
          <thead>
            <tr>
              <TableHead aria-label="Actions" />
            </tr>
          </thead>
        </table>
      </>,
    );
    expect(screen.getByRole("link", { name: /^Inbox\s+4 to answer$/ })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Actions" }).textContent).toBe("Actions");
  });

  it("AC-F014-3 NavItem marks the current page and shows waiting work", () => {
    render(
      <Nav label="Main">
        <NavItem href="/inbox" icon="inbox" label="Inbox" count={6} current />
        <NavItem href="/review" icon="review" label="Review" />
        <NavItem asChild icon="companies" label="Companies">
          <a href="/companies" />
        </NavItem>
      </Nav>,
    );
    expect(screen.getByRole("navigation", { name: "Main" })).toBeDefined();
    const inbox = screen.getByRole("link", { name: "Inbox 6" });
    expect(inbox.getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "Review" }).getAttribute("aria-current")).toBeNull();
    expect(screen.getByRole("link", { name: "Companies" }).className).toBe("ce-nav-item");
  });

  it("AC-F014-3 Evidence marks the quote, names the source and shows the check only when passed", () => {
    render(
      <>
        <Evidence
          id="ev-1"
          number={1}
          quote="Now hiring"
          source="Careers page"
          checkLabel="Quote matches the saved page"
        />
        <Evidence id="ev-2" number={2} quote="60+ clients" source="About page" />
        <EvidenceRef number={1} target="ev-1" label="Evidence 1" />
      </>,
    );
    expect(screen.getByText("Now hiring").tagName).toBe("MARK");
    expect(screen.getByText("Now hiring").className).toBe("ce-mark");
    expect(screen.getAllByText("Quote matches the saved page")).toHaveLength(1);
    const ref = screen.getByRole("link", { name: "Evidence 1" });
    expect(ref.getAttribute("href")).toBe("#ev-1");
    expect(ref.className).toBe("ce-ref");
  });

  it("AC-F014-3 Letter sets the body in the Letter family with its subject and slots", () => {
    render(
      <Letter subject="Billing for 60+ clients">
        <p>
          Hi Priya, <LetterSlot>opener from evidence</LetterSlot>
        </p>
      </Letter>,
    );
    const letter = screen.getByRole("article");
    expect(letter.className).toBe("ce-letter");
    expect(screen.getByText("Billing for 60+ clients").className).toBe("ce-letter__subject");
    expect(screen.getByText("opener from evidence").className).toBe("ce-slot");
  });

  it("AC-F014-3 Notice has the agent, caution and neutral variants with actions", () => {
    render(
      <>
        <Notice tone="agent" title="Interested.">
          Asks about QuickBooks.
        </Notice>
        <Notice
          tone="caution"
          title="Signed out."
          actions={<Button variant="caution">Reconnect</Button>}
        >
          Sends are paused.
        </Notice>
        <Notice>Tracking is off.</Notice>
      </>,
    );
    const notice = (text: string) => screen.getByText(text).closest("[data-slot=notice]");
    expect(notice("Asks about QuickBooks.")?.className).toBe("ce-notice ce-notice--agent");
    expect(notice("Sends are paused.")?.className).toBe("ce-notice ce-notice--caution");
    expect(notice("Tracking is off.")?.className).toBe("ce-notice");
    expect(screen.getByText("Interested.").tagName).toBe("STRONG");
    expect(screen.getByRole("button", { name: "Reconnect" })).toBeDefined();
  });
});
