/**
 * The words routes give their fields, for agents (CR-224). Routes describe a
 * field with `.openapi({ description })`, which only the OpenAPI document
 * reads: `z.toJSONSchema`, which publishes a tool's input, does not. So the
 * input is written once as an OpenAPI schema too, and each description found
 * there is registered on its Zod schema, where both ways of publishing a
 * tool read it. A field that says its own words with `.describe` keeps them.
 */
import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import { z } from "zod";

type Json = Readonly<Record<string, unknown>>;

const objectOf = (value: unknown): Json | undefined =>
  typeof value === "object" && value !== null ? (value as Json) : undefined;

/** `input` as the OpenAPI document writes it, with the schemas it names. */
function documented(input: z.ZodType) {
  const scratch = new OpenAPIHono();
  scratch.openAPIRegistry.registerPath(
    createRoute({
      method: "post",
      path: "/",
      request: { body: { content: { "application/json": { schema: input } } } },
      responses: { 204: { description: "Nothing" } },
    }),
  );
  const document = scratch.getOpenAPI31Document({
    openapi: "3.1.0",
    info: { title: "input", version: "1" },
  });
  const body = document.paths?.["/"]?.post?.requestBody;
  const media = body !== undefined && "content" in body ? body.content : undefined;
  const named = objectOf(document.components?.schemas) ?? {};
  return { root: objectOf(media?.["application/json"]?.schema), named };
}

/** The OpenAPI schema at the place `path` names in the JSON Schema of the same input. */
function at(path: readonly (string | number)[], root: Json | undefined, named: Json) {
  const seen = (node: Json | undefined): Json | undefined => {
    const ref = node?.["$ref"];
    return typeof ref === "string" ? objectOf(named[ref.split("/").at(-1) ?? ""]) : node;
  };
  let node = root;
  for (let index = 0; index < path.length; index += 1) {
    const step = path[index] ?? "";
    const here: Json | undefined = seen(node);
    if (step === "anyOf" || step === "oneOf") {
      const choices = here?.["anyOf"] ?? here?.["oneOf"];
      index += 1;
      // OpenAPI writes "or null" as a second type, so its one choice is the schema itself.
      node = Array.isArray(choices) ? objectOf(choices[Number(path[index])]) : here;
    } else node = objectOf(here?.[step]);
  }
  return node?.["description"] ?? seen(node)?.["description"];
}

/** How tools publish an input as JSON Schema. */
export const PUBLISHED_AS = {
  io: "input",
  target: "draft-2020-12",
  unrepresentable: "any",
} as const;

function innerOf(schema: z.core.$ZodType): unknown {
  return "innerType" in schema._zod.def ? schema._zod.def.innerType : undefined;
}

const saysOwn = (schema: z.core.$ZodType) =>
  z.globalRegistry.get(schema)?.description !== undefined;

const done = new WeakSet<z.ZodType>();

/** Registers what the routes say of `input`'s fields, once per schema. */
export function describeFields(input: z.ZodType): void {
  if (done.has(input)) return;
  done.add(input);
  const { root, named } = documented(input);
  const places = new Map<string, { path: (string | number)[]; schemas: Set<z.core.$ZodType> }>();
  z.toJSONSchema(input, {
    ...PUBLISHED_AS,
    override: ({ zodSchema, path }) => {
      const key = path.join("\n");
      const place = places.get(key) ?? { path, schemas: new Set() };
      places.set(key, place);
      place.schemas.add(zodSchema);
    },
  });
  for (const { path, schemas } of places.values()) {
    if (path.length === 0) continue;
    const wrapped = new Set([...schemas].map(innerOf));
    // The outermost of `x.optional()` and `x`: `x` may be another field's too.
    const field = [...schemas].find((schema) => !wrapped.has(schema));
    if (field === undefined || [...schemas].some((each) => saysOwn(each))) continue;
    const description = at(path, root, named);
    if (typeof description === "string")
      z.globalRegistry.add(field, { ...z.globalRegistry.get(field), description });
  }
}
