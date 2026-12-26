/**
 * The OpenAPI document, generated from the registered routes' zod schemas
 * (AC-F007-2). `apps/api/openapi.json` is this document, committed; a Workers
 * test fails `pnpm verify` when the two differ. Regenerate with
 * `node apps/api/src/http/openapi/write-openapi.js` from the repository root.
 */
import { BRAND } from "@ce/brand";
import type { Api } from "../types.ts";

export const OPENAPI_INFO = Object.freeze({
  title: `${BRAND.name} API`,
  version: "0.1.0",
  description: [
    `The ${BRAND.name} API Worker. Every operation names its permission in \`x-permission\` (\`public\` or a permission key).`,
    "Paging: a list answers `{ items, nextCursor }`, `limit` items at a time. Pass `nextCursor` back unchanged as `cursor` to read the next page; `nextCursor: null` means there is none. `next`, `before`, `after`, `offset` and `page` still work where a route lists them, and are deprecated.",
    "Retries: create routes that list the `Idempotency-Key` header accept a key you choose; the same key and body within its time answer the first answer again instead of creating twice.",
  ].join("\n\n"),
});

export type OpenApiDocument = ReturnType<Api["getOpenAPI31Document"]>;

export function buildOpenApiDocument(api: Api): OpenApiDocument {
  return api.getOpenAPI31Document({ openapi: "3.1.0", info: { ...OPENAPI_INFO } });
}
