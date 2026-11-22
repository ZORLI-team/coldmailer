// T-050: pattern learning (AC-F039-2): names folded for addresses, the
// patterns a known address follows, and the domain's pattern learned from
// known addresses, weak below CONTACT_PATTERN_MIN_EXAMPLES.
import { CONTACT_PATTERN_MIN_EXAMPLES } from "@ce/core/constants";
import { describe, expect, it } from "vitest";
import { folded, nameParts, type PersonName } from "./names.ts";
import {
  addressFor,
  EMAIL_PATTERNS,
  isEmailPattern,
  learnPattern,
  localPartFor,
  patternsOf,
} from "./patterns.ts";

const name = (written: string): PersonName => {
  const parts = nameParts(written);
  if (parts === null) throw new Error(`no name in ${written}`);
  return parts;
};
const DOMAIN = "copperleafdigital.example";

describe("names", () => {
  it("AC-F039-2 reads first and last names, leaving out titles, suffixes and middle names", () => {
    expect(nameParts("  Dr.  Priya   K. Shah  Jr ")).toEqual({
      full: "Dr. Priya K. Shah Jr",
      first: "Priya",
      last: "Shah",
    });
    expect(nameParts("Owen")).toEqual({ full: "Owen", first: "Owen", last: null });
    expect(nameParts("  ")).toBeNull();
    expect(nameParts("—")).toBeNull();
  });

  it("AC-F039-2 folds a name part to letters a to z for an address", () => {
    expect(folded("Zoë")).toBe("zoe");
    expect(folded("O'Brien-Hall")).toBe("obrienhall");
    expect(folded("Strauß")).toBe("strauss");
    expect(folded("Łukasz")).toBe("ukasz");
  });
});

describe("address patterns", () => {
  it("AC-F039-2 makes the part before the @ for each pattern", () => {
    const priya = name("Priya Shah");
    expect(EMAIL_PATTERNS.map((pattern) => localPartFor(pattern, priya))).toEqual([
      "priya.shah",
      "priya",
      "pshah",
      "priyashah",
      "p.shah",
      "priya_shah",
      "priya-shah",
      "priyas",
      "shah",
      "shah.priya",
      "shahpriya",
      "shahp",
    ]);
    expect(localPartFor("first.last", name("Owen"))).toBeNull();
    expect(addressFor("flast", priya, DOMAIN)).toBe(`pshah@${DOMAIN}`);
    expect(isEmailPattern("first.last")).toBe(true);
    expect(isEmailPattern("whatever")).toBe(false);
  });

  it("AC-F039-2 names the patterns a known address follows", () => {
    expect(patternsOf(name("Tom Becker"), "tom.becker")).toEqual(["first.last"]);
    expect(patternsOf(name("Tom Becker"), "TBecker")).toEqual(["flast"]);
    expect(patternsOf(name("Tom Becker"), "hello")).toEqual([]);
  });

  it("AC-F039-2 learns the pattern most known addresses at the domain follow", () => {
    const learned = learnPattern(
      [
        { name: name("Priya Shah"), address: `priya.shah@${DOMAIN}` },
        { name: name("Tom Becker"), address: `Tom.Becker@${DOMAIN}` },
        { name: name("Ana Lima"), address: `alima@${DOMAIN}` },
        // Another domain, and the same address twice, do not count.
        { name: name("Lena Fischer"), address: "lfischer@elsewhere.example" },
        { name: name("Priya Shah"), address: `priya.shah@${DOMAIN}` },
      ],
      DOMAIN,
    );
    expect(learned).toEqual({ pattern: "first.last", examples: 2, confident: true });
    expect(CONTACT_PATTERN_MIN_EXAMPLES).toBe(2);
  });

  it("AC-F039-2 a pattern backed by fewer than CONTACT_PATTERN_MIN_EXAMPLES addresses is weak; none is null", () => {
    expect(learnPattern([{ name: name("Owen Price"), address: `owen@${DOMAIN}` }], DOMAIN)).toEqual(
      { pattern: "first", examples: 1, confident: false },
    );
    expect(
      learnPattern([{ name: name("Owen Price"), address: `hi@${DOMAIN}` }], DOMAIN),
    ).toBeNull();
    expect(learnPattern([], DOMAIN)).toBeNull();
  });

  it("AC-F039-2 a tie goes to the more common pattern", () => {
    const learned = learnPattern(
      [
        { name: name("Priya Shah"), address: `pshah@${DOMAIN}` },
        { name: name("Tom Becker"), address: `tom.becker@${DOMAIN}` },
      ],
      DOMAIN,
    );
    expect(learned?.pattern).toBe("first.last");
  });
});
