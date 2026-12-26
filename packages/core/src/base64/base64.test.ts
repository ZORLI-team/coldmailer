import { describe, expect, it } from "vitest";
import { fromBase64Url, toBase64, toBase64Url } from "./index.ts";

const BYTES = new Uint8Array([251, 255, 191, 0]);

describe("@ce/core/base64", () => {
  it("writes base64, and base64url with its own letters and no padding", () => {
    expect(toBase64(BYTES)).toBe("+/+/AA==");
    expect(toBase64Url(BYTES)).toBe("-_-_AA");
  });

  it("reads back what it wrote, whatever its length", () => {
    for (const length of [0, 1, 2, 3, 4])
      expect(fromBase64Url(toBase64Url(BYTES.slice(0, length)))).toEqual(BYTES.slice(0, length));
  });

  it("answers null for padded, standard or broken text", () => {
    for (const text of ["-_-_AA==", "+/+/", "a b", "A"]) expect(fromBase64Url(text)).toBeNull();
  });
});
