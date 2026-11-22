import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  GENERATED_DIR,
  generateClientFiles,
  readOpenApiDocument,
} from "../scripts/openapi/generate-files.ts";
import { readOperations } from "../scripts/openapi/read-operations.ts";
import { hookName, REGENERATE } from "../scripts/openapi/render.ts";
import { operations } from "../src/generated/operations.ts";
import * as hooks from "../src/generated/hooks.ts";

const packageJson = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
) as { scripts: Record<string, string> };

describe("generated client", () => {
  it(`AC-F016-1 the committed client is current with openapi.json (if this fails, run: ${REGENERATE})`, async () => {
    const files = await generateClientFiles();
    expect(readdirSync(GENERATED_DIR).sort()).toEqual(Object.keys(files).sort());
    for (const [name, text] of Object.entries(files))
      expect(readFileSync(join(GENERATED_DIR, name), "utf8"), name).toBe(text);
  });

  it("AC-F016-1 regenerates from openapi.json with one command", () => {
    expect(REGENERATE).toBe("pnpm --filter @ce/client generate");
    expect(packageJson.scripts["generate"]).toBe("node scripts/generate.ts");
  });

  it("AC-F016-1 a changed openapi.json leaves the committed client stale", async () => {
    const document = structuredClone(readOpenApiDocument()) as {
      paths: Record<string, unknown>;
    };
    document.paths["/v1/widgets"] = {
      get: {
        operationId: "listWidgets",
        summary: "List widgets",
        "x-permission": "widgets.read",
        responses: {
          "200": {
            description: "Widgets.",
            content: {
              "application/json": { schema: { type: "array", items: { type: "string" } } },
            },
          },
        },
      },
    };
    const files = await generateClientFiles(document);
    expect(files["operations.ts"]).toContain("listWidgets: {");
    expect(files["hooks.ts"]).toContain(
      'export const useListWidgets = createQueryHook("listWidgets");',
    );
    expect(files["operations.ts"]).not.toBe(
      readFileSync(join(GENERATED_DIR, "operations.ts"), "utf8"),
    );
  });

  it("AC-F016-2 every operation of the API has a typed entry and a hook", () => {
    const fromDocument = readOperations(readOpenApiDocument());
    expect(Object.keys(operations).sort()).toEqual(fromDocument.map((operation) => operation.id));
    for (const operation of fromDocument) {
      const spec = operations[operation.id as keyof typeof operations];
      expect(spec.method).toBe(operation.method.toUpperCase());
      expect(spec.path).toBe(operation.path);
      expect(hooks[hookName(operation.id) as keyof typeof hooks]).toBeTypeOf("function");
    }
  });

  it("refuses an operation without an operationId, or one used twice", () => {
    const answer = { "200": { description: "ok" } };
    const twice = {
      openapi: "3.1.0",
      paths: {
        "/a": { get: { operationId: "same", responses: answer } },
        "/b": { get: { operationId: "same", responses: answer } },
      },
    };
    expect(() => readOperations(twice)).toThrow(/used twice/);
    const missing = { openapi: "3.1.0", paths: { "/a": { get: { responses: answer } } } };
    expect(() => readOperations(missing)).toThrow(/operationId/);
    const failing = {
      openapi: "3.1.0",
      paths: { "/a": { get: { operationId: "a", responses: { "500": answer["200"] } } } },
    };
    expect(() => readOperations(failing)).toThrow(/no success answer/);
  });
});
