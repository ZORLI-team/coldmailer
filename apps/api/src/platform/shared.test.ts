// CR-228: the small shared pieces of the API that used to be written in many places.
import { describe, expect, it } from "vitest";
import { hexOf, sameDigest, sha256Hex } from "./digest.ts";
import { replaceable, replaceableClock } from "./replaceable.ts";

describe("digest", () => {
  it("CR-228 hashes a text and its bytes to the same hex", async () => {
    const abc = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
    expect(await sha256Hex("abc")).toBe(abc);
    expect(await sha256Hex(new TextEncoder().encode("abc"))).toBe(abc);
    expect(hexOf(new Uint8Array([0, 10, 255]))).toBe("000aff");
  });

  it("CR-228 compares two digests, also of different lengths", () => {
    expect(sameDigest("abc", "abc")).toBe(true);
    expect(sameDigest("abc", "abd")).toBe(false);
    expect(sameDigest("abc", "abcd")).toBe(false);
  });
});

describe("replaceable", () => {
  it("CR-228 answers the previous value, so a test can put it back", () => {
    const value = replaceable("first");
    expect(value.replace("second")).toBe("first");
    expect(value.get()).toBe("second");
  });

  it("CR-228 a clock follows its replacement", () => {
    const clock = replaceableClock();
    const previous = clock.replace(() => 5);
    expect(clock.now()).toBe(5);
    clock.replace(previous);
    expect(clock.now()).toBeGreaterThan(5);
  });
});
