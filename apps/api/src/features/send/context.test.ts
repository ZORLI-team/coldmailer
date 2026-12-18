// CR-139: a run started before the instance moved to its own domain puts the
// current API_BASE_URL in its unsubscribe links.
import { describe, expect, it } from "vitest";
import { currentBaseUrl } from "./context.ts";

describe("the unsubscribe links' origin for a running sequence", () => {
  it("CR-139 takes the API_BASE_URL override when it is a valid https URL, else the origin the run started with", () => {
    const started = "https://coldmailer-api.example.workers.dev";
    expect(currentBaseUrl("https://api.example.com/", started)).toBe("https://api.example.com");
    expect(currentBaseUrl(undefined, started)).toBe(started);
    expect(currentBaseUrl("not a url", started)).toBe(started);
    expect(currentBaseUrl("http://api.example.com", started)).toBe(started);
  });
});
