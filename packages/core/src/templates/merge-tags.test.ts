// CR-164: company and mailbox merge tags in emails, footers and signatures.
import { describe, expect, it } from "vitest";
import {
  customTagsSchema,
  customTagValues,
  emptySlots,
  isSignatureTemplate,
  mergeTagLevel,
  renderBlock,
} from "./merge-tags.ts";

const VALUES = { sender_name: "Sam Rivera", our_company: "Brightside", sender_phone: null };

describe("merge tags", () => {
  it("CR-164 the prefix says where a tag's value is kept", () => {
    expect(mergeTagLevel("our_vat_number")).toBe("company");
    expect(mergeTagLevel("sender_name")).toBe("mailbox");
    expect(mergeTagLevel("company")).toBeNull();
  });

  it("CR-164 a block is filled, and a line whose optional tags are all empty is left out", () => {
    const source = "{{sender_name}}, {{our_company}}\nTel: {{sender_phone?}}\nLondon";
    expect(renderBlock(source, VALUES)).toBe("Sam Rivera, Brightside\nLondon");
    expect(renderBlock(source, { ...VALUES, sender_phone: "020 1" })).toBe(
      "Sam Rivera, Brightside\nTel: 020 1\nLondon",
    );
  });

  it("CR-164 a required tag without a value refuses the block and is named", () => {
    expect(() => renderBlock("Tel: {{sender_phone}}", VALUES)).toThrow(
      expect.objectContaining({
        code: "template.merge_tag_empty",
        details: { slots: ["sender_phone"] },
      }),
    );
    expect(emptySlots(["{{our_company}} {{our_email}}", "{{ai:ps}}"], VALUES)).toEqual([
      "our_email",
      "ai:ps",
    ]);
  });

  it("CR-164 text that is not a template, and braces inside a value, stay as written", () => {
    expect(renderBlock("Sam {{ Brightside", VALUES)).toBe("Sam {{ Brightside");
    expect(renderBlock("{{our_company}}", { our_company: "{{sender_name}}" })).toBe(
      "{{sender_name}}",
    );
  });

  it("CR-164 a signature takes only company and mailbox tags", () => {
    expect(isSignatureTemplate("Sam\n{{our_company}}")).toBe(true);
    expect(isSignatureTemplate("Hi {{first_name}}")).toBe(false);
    expect(isSignatureTemplate("{{ai:opener}}")).toBe(false);
    expect(isSignatureTemplate("{{our company}}")).toBe(false);
  });

  it("CR-164 added tags have their own readable names, and none that is built in", () => {
    const tags = customTagsSchema("company");
    const ok = [{ name: "vat_number", value: "GB 1" }];
    expect(tags.safeParse(ok).success).toBe(true);
    expect(customTagValues("company", ok)).toEqual({ our_vat_number: "GB 1" });
    for (const bad of [
      [{ name: "company", value: "x" }],
      [{ name: "VAT number", value: "x" }],
      [{ name: "vat", value: " " }],
      [{ name: "vat", value: "a\nb" }],
      [...ok, ...ok],
    ])
      expect(tags.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
  });
});
