import { describe, expect, it } from "vitest";
import { docComment, schemaToType } from "../scripts/openapi/schema-to-type.ts";

const context = { refPrefix: "Schemas." };
const typeOf = (schema: Record<string, unknown>) => schemaToType(schema, context);

describe("JSON Schema to TypeScript", () => {
  it("AC-F016-1 maps scalars, nullable type lists, enums and constants", () => {
    expect(typeOf({ type: "string", format: "date-time" })).toBe("string");
    expect(typeOf({ type: "integer", minimum: 0 })).toBe("number");
    expect(typeOf({ type: ["string", "null"] })).toBe("string | null");
    expect(typeOf({ type: "string", enum: ["a", "b"] })).toBe('"a" | "b"');
    expect(typeOf({ const: 3 })).toBe("3");
    expect(typeOf({})).toBe("unknown");
  });

  it("AC-F016-1 maps references, unions, intersections and arrays", () => {
    expect(typeOf({ $ref: "#/components/schemas/EventPage" })).toBe("Schemas.EventPage");
    expect(typeOf({ anyOf: [{ type: "string" }, { type: "number" }] })).toBe("string | number");
    expect(typeOf({ anyOf: [{ type: "string" }, {}] })).toBe("unknown");
    expect(typeOf({ allOf: [{ $ref: "#/components/schemas/A" }, { type: "object" }] })).toBe(
      "Schemas.A & Record<string, unknown>",
    );
    expect(typeOf({ type: "array", items: { type: ["string", "null"] } })).toBe(
      "(string | null)[]",
    );
    expect(typeOf({ type: "array" })).toBe("unknown[]");
    expect(() => typeOf({ $ref: "https://elsewhere/schema" })).toThrow(/Unsupported \$ref/);
    expect(() => typeOf({ type: "file" })).toThrow(/Unsupported JSON Schema type/);
  });

  it("AC-F016-1 maps objects with optional, quoted and extra properties", () => {
    const type = typeOf({
      type: "object",
      properties: {
        id: { type: "string", description: "The id." },
        "x-count": { type: "number" },
      },
      required: ["id"],
      additionalProperties: { type: "boolean" },
    });
    expect(type).toBe(
      '{\n/** The id. */\nid: string;\n"x-count"?: number;\n[key: string]: boolean;\n}',
    );
    expect(typeOf({ type: "object", additionalProperties: false })).toBe("Record<string, never>");
    expect(typeOf({ properties: { a: { type: "string" } }, required: ["a"] })).toBe(
      "{\na: string;\n}",
    );
  });

  it("writes descriptions as JSDoc that cannot close early", () => {
    expect(docComment("One line */ here")).toBe("/** One line *\\/ here */\n");
    expect(docComment("First\nsecond")).toBe("/**\n * First\n * second\n */\n");
    expect(docComment(undefined)).toBe("");
  });
});
