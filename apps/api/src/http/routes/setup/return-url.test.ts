// CR-066: setup tests BuildBase's sign-in request with the app's /sign-in
// address, the one the admin registers, not the API's own address.
import { describe, expect, it } from "vitest";
import { signInReturnUrl } from "./buildbase.ts";

describe("the sign-in return address setup sends to BuildBase", () => {
  it("AC-F009-2 is the app's /sign-in page, from the setup page's origin", () => {
    expect(
      signInReturnUrl("https://app.example.com", "https://api.example.com/v1/setup/buildbase"),
    ).toBe("https://app.example.com/sign-in");
  });

  it("AC-F009-2 falls back to the API's origin when no browser origin is sent", () => {
    expect(signInReturnUrl(undefined, "https://api.example.com/v1/setup/buildbase")).toBe(
      "https://api.example.com/sign-in",
    );
    expect(signInReturnUrl("null", "https://api.example.com/v1/setup/buildbase")).toBe(
      "https://api.example.com/sign-in",
    );
  });
});
