/**
 * The generated files of @ce/client, formatted with the repository's
 * Prettier config, from the committed apps/api/openapi.json. The staleness
 * test compares these with the committed files (AC-F016-1).
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { format, resolveConfig } from "prettier";
import { renderClientFiles } from "./render.ts";
import { isSchema } from "./schema-to-type.ts";

export const OPENAPI_FILE = fileURLToPath(
  new URL("../../../../apps/api/openapi.json", import.meta.url),
);
export const GENERATED_DIR = fileURLToPath(new URL("../../src/generated/", import.meta.url));

export function readOpenApiDocument(file = OPENAPI_FILE): Readonly<Record<string, unknown>> {
  const document: unknown = JSON.parse(readFileSync(file, "utf8"));
  if (!isSchema(document) || typeof document["openapi"] !== "string")
    throw new Error(`${file} is not an OpenAPI document`);
  if (!document["openapi"].startsWith("3.1"))
    throw new Error(`Expected OpenAPI 3.1, found ${document["openapi"]}`);
  return document;
}

/** File name to formatted text, ready to write into src/generated/. */
export async function generateClientFiles(
  document = readOpenApiDocument(),
): Promise<Record<string, string>> {
  const files: Record<string, string> = {};
  for (const [name, text] of Object.entries(renderClientFiles(document))) {
    const filepath = `${GENERATED_DIR}${name}`;
    const options = (await resolveConfig(filepath)) ?? {};
    files[name] = await format(text, { ...options, filepath });
  }
  return files;
}
