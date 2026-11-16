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
import { register } from "node:module";
import { fileURLToPath } from "node:url";
import { format, resolveConfig } from "prettier";

// Plain Node cannot load the Workers runtime modules (`cloudflare:*`) that
// some route files import (sockets, Durable Objects). Building the document
// only needs route definitions, so those modules resolve to inert stubs here.
const stubs = {
  "cloudflare:sockets":
    "export function connect() { throw new Error('cloudflare:sockets is not available in write-openapi'); }",
  "cloudflare:workers":
    "export const env = {}; export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } } export class WorkflowEntrypoint {} export class WorkerEntrypoint {}",
};
const hooks = `
const stubs = ${JSON.stringify(stubs)};
export async function resolve(specifier, context, next) {
  if (specifier in stubs) return { url: "stub:" + specifier, shortCircuit: true };
  return next(specifier, context);
}
export async function load(url, context, next) {
  if (url.startsWith("stub:")) return { format: "module", source: stubs[url.slice(5)], shortCircuit: true };
  return next(url, context);
}`;
register(`data:text/javascript,${encodeURIComponent(hooks)}`);

const { createApp } = await import("../app.ts");
const { buildOpenApiDocument } = await import("./document.ts");

const target = fileURLToPath(new URL("../../../openapi.json", import.meta.url));
const document = buildOpenApiDocument(createApp());
const options = (await resolveConfig(target)) ?? {};
const text = await format(JSON.stringify(document), { ...options, filepath: target });
writeFileSync(target, text);
process.stdout.write(`wrote ${target}\n`);
