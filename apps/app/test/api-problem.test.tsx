// CR-123 (UI-9): one shared way a failed request reads; the API's own English never shows.
import { ApiError } from "@ce/client";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ApiProblem, problemText } from "../src/components/problem/api-problem.tsx";

function failure(code: string, correlationId: string | null, details = {}): ApiError {
  return new ApiError({
    code,
    kind: "permanent",
    message: "Missing the `settings.update` permission.",
    status: 403,
    details,
    correlationId,
  });
}

describe("CR-123 ApiProblem", () => {
  it("UI-9 uses the screen's words for a code it knows, with the reference", () => {
    render(<ApiProblem area="offers" error={failure("auth.forbidden", "cor_1")} />);
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("Your role cannot change offers. Ask a workspace admin.");
    expect(alert.textContent).toContain("Reference cor_1");
    expect(alert.textContent).not.toContain("settings.update");
  });

  it("UI-9 falls back to the app-wide words, then to a general line with the reference", () => {
    expect(problemText(failure("client.network_failed", null), "results")).toBe(
      "The app could not reach the server. Check your connection and try again.",
    );
    render(<ApiProblem area="results" error={failure("internal.unexpected", "cor_2")} />);
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("That did not work");
    expect(alert.textContent).toContain(
      "Try again in a moment. If it keeps happening, quote reference cor_2 when you ask for help.",
    );
    expect(alert.textContent).not.toContain("permission");
  });

  it("UI-9 fills the words from the error's details, times as dates", () => {
    const error = failure("campaign.contact_cooling_down", null, {
      mayJoinAt: Date.UTC(2027, 1, 15, 12),
    });
    expect(problemText(error, "review")).toBe(
      "This contact finished a sequence recently, so they may join another campaign from 15 Feb 2027.",
    );
  });

  it("UI-9 shows nothing without an error", () => {
    const { container } = render(<ApiProblem area="inbox" error={null} />);
    expect(container.textContent).toBe("");
  });
});
