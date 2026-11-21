/**
 * Turns the JSON Schema (2020-12, as OpenAPI 3.1 writes it) of apps/api/openapi.json
 * into TypeScript type text. It covers what @hono/zod-openapi emits: $ref, enum,
 * const, anyOf/oneOf/allOf, type lists, objects (properties, required,
 * additionalProperties) and arrays. Validation keywords (pattern, minimum,
 * format...) do not change the type and are left out; descriptions become JSDoc.
 */

export type JsonSchema = Readonly<Record<string, unknown>>;

const REF_PREFIX = "#/components/schemas/";
const IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

export interface TypeContext {
  /** Prefix for a referenced component schema, for example `Schemas.`. */
  readonly refPrefix: string;
}

export function isSchema(value: unknown): value is JsonSchema {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function schemaList(value: unknown): JsonSchema[] {
  return Array.isArray(value) ? value.filter(isSchema) : [];
}

export function refName(ref: string): string {
  if (!ref.startsWith(REF_PREFIX)) throw new Error(`Unsupported $ref ${ref}`);
  const name = ref.slice(REF_PREFIX.length);
  if (!IDENTIFIER.test(name)) throw new Error(`Schema name ${name} is not an identifier`);
  return name;
}

export function propertyKey(name: string): string {
  return IDENTIFIER.test(name) ? name : JSON.stringify(name);
}

/** A JSDoc block for a description, or nothing. */
export function docComment(description: unknown, indent = ""): string {
  if (typeof description !== "string" || description.trim() === "") return "";
  const lines = description.replaceAll("*/", "*\\/").split("\n");
  if (lines.length === 1) return `${indent}/** ${lines[0] ?? ""} */\n`;
  return `${indent}/**\n${lines.map((line) => `${indent} * ${line}`).join("\n")}\n${indent} */\n`;
}

function union(parts: readonly string[]): string {
  const unique = [...new Set(parts)];
  if (unique.includes("unknown")) return "unknown";
  return unique.length === 1 ? (unique[0] ?? "never") : unique.map(wrap).join(" | ");
}

function wrap(type: string): string {
  return type.startsWith("{") || !/[|&]/.test(type) ? type : `(${type})`;
}

function objectType(schema: JsonSchema, context: TypeContext): string {
  const properties = isSchema(schema["properties"]) ? schema["properties"] : {};
  const required = new Set(
    Array.isArray(schema["required"])
      ? schema["required"].filter((key) => typeof key === "string")
      : [],
  );
  const members = Object.entries(properties).flatMap(([name, value]) => {
    if (!isSchema(value)) return [];
    const optional = required.has(name) ? "" : "?";
    return [
      `${docComment(value["description"])}${propertyKey(name)}${optional}: ${schemaToType(value, context)};`,
    ];
  });
  const extra = schema["additionalProperties"];
  if (isSchema(extra)) members.push(`[key: string]: ${schemaToType(extra, context)};`);
  if (members.length === 0)
    return extra === false ? "Record<string, never>" : "Record<string, unknown>";
  return `{\n${members.join("\n")}\n}`;
}

function typeOf(name: string, schema: JsonSchema, context: TypeContext): string {
  switch (name) {
    case "string":
      return "string";
    case "number":
    case "integer":
      return "number";
    case "boolean":
      return "boolean";
    case "null":
      return "null";
    case "array": {
      const items = isSchema(schema["items"]) ? schemaToType(schema["items"], context) : "unknown";
      return `${wrap(items)}[]`;
    }
    case "object":
      return objectType(schema, context);
    default:
      throw new Error(`Unsupported JSON Schema type ${name}`);
  }
}

export function schemaToType(schema: JsonSchema, context: TypeContext): string {
  const ref = schema["$ref"];
  if (typeof ref === "string") return `${context.refPrefix}${refName(ref)}`;
  if (Array.isArray(schema["enum"]))
    return union(schema["enum"].map((value) => JSON.stringify(value)));
  if ("const" in schema) return JSON.stringify(schema["const"]);
  const anyOf = schemaList(schema["anyOf"] ?? schema["oneOf"]);
  if (anyOf.length > 0) return union(anyOf.map((part) => schemaToType(part, context)));
  const allOf = schemaList(schema["allOf"]);
  if (allOf.length > 0) return allOf.map((part) => wrap(schemaToType(part, context))).join(" & ");
  const type = schema["type"];
  if (Array.isArray(type)) return union(type.map((name) => typeOf(String(name), schema, context)));
  if (typeof type === "string") return typeOf(type, schema, context);
  if (isSchema(schema["properties"])) return objectType(schema, context);
  return "unknown";
}
