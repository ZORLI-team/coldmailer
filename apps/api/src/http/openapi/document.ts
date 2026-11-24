/**
 * The OpenAPI document, generated from the registered routes' zod schemas
 * (AC-F007-2). `apps/api/openapi.json` is this document, committed; a Workers
 * test fails `pnpm verify` when the two differ. Regenerate with
 * `node apps/api/src/http/openapi/write-openapi.js` from the repository root.
 */
import { BRAND } from "@ce/brand";
import type { Api } from "../types.ts";

export const OPENAPI_INFO = Object.freeze({
  title: `${BRAND.slug} API`,
  version: "0.1.0",
  description: [
    `The ${BRAND.slug} API Worker. Every operation names its permission in \`x-permission\` (\`public\` or a permission key).`,
    "Paging: a list answers `{ items, next }`, a page at a time of a size the route fixes. Pass `next` back unchanged as the query parameter the route names (`after` or `before` for a cursor, `offset` for a numbered page) to read the next page; `next: null` means there is none.",
    "Retries: create routes that list the `Idempotency-Key` header accept a key you choose; the same key and body within its time answer the first answer again instead of creating twice.",
  ].join("\n\n"),
});

export type OpenApiDocument = ReturnType<Api["getOpenAPI31Document"]>;

export function buildOpenApiDocument(api: Api): OpenApiDocument {
  return api.getOpenAPI31Document({ openapi: "3.1.0", info: { ...OPENAPI_INFO } });
}
