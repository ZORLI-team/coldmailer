// @ts-check
/**
 * Writes apps/api/openapi.json from the registered routes (AC-F007-2). Run
 * from the repository root after changing a route:
 *
 *   node apps/api/src/http/openapi/write-openapi.js
 *
 * Node 22 runs the TypeScript sources directly (type stripping). The file is
 * formatted with the repository's Prettier config so `pnpm format:check` passes.
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { format, resolveConfig } from "prettier";
import { createApp } from "../app.ts";
import { buildOpenApiDocument } from "./document.ts";

const target = fileURLToPath(new URL("../../../openapi.json", import.meta.url));
const document = buildOpenApiDocument(createApp());
const options = (await resolveConfig(target)) ?? {};
const text = await format(JSON.stringify(document), { ...options, filepath: target });
writeFileSync(target, text);
process.stdout.write(`wrote ${target}\n`);
