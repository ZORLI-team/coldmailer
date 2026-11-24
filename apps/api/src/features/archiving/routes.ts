/**
 * `POST /{id}/archive` and `POST /{id}/restore` for offers, personas,
 * sequences and companies (CR-123, FLOW-9), each behind the permission that
 * edits the item, mounted in that feature's own routes. The handler's work
 * is loaded per request (`handle.ts`), so mounting imports nothing more.
 */
import { createRoute, z } from "@hono/zod-openapi";
import type { Context } from "hono";
import { defineRoute, type ApiRoute } from "../../http/registry.ts";
import { errorResponse } from "../../http/routes/platform/error-schema.ts";
import type { AppEnv } from "../../http/types.ts";

const KIND_NAMES = ["offer", "persona", "sequence", "company"] as const;
type Kind = (typeof KIND_NAMES)[number];

const NAMES: Readonly<
  Record<Kind, { tag: string; operation: string; permission: `${string}.${string}` }>
> = {
  offer: { tag: "offers", operation: "Offer", permission: "offers.update" },
  persona: { tag: "personas", operation: "Persona", permission: "offers.update" },
  sequence: { tag: "sequences", operation: "Sequence", permission: "campaigns.launch" },
  company: { tag: "companies", operation: "Company", permission: "campaigns.launch" },
};

const paramsSchema = z.object({
  id: z
    .string()
    .min(1)
    .max(64)
    .openapi({ param: { name: "id", in: "path" } }),
});

export const archiveStateSchema = z
  .object({
    kind: z.enum(KIND_NAMES),
    id: z.string(),
    archivedAt: z.number().int().nullable(),
  })
  .openapi("ArchiveState");

function route(kind: Kind, archive: boolean): ApiRoute {
  const { tag, operation, permission } = NAMES[kind];
  const verb = archive ? "archive" : "restore";
  return defineRoute({
    permission,
    route: createRoute({
      method: "post",
      path: `/{id}/${verb}`,
      operationId: `${verb}${operation}`,
      tags: [tag],
      summary: archive
        ? `Archive the ${kind}: hidden from lists (\`?archived=true\` shows it), kept whole; refused while in use`
        : `Restore an archived ${kind} to the lists`,
      request: { params: paramsSchema },
      responses: {
        200: {
          description: `The ${kind}'s archive state.`,
          content: { "application/json": { schema: archiveStateSchema } },
        },
        401: errorResponse("Not signed in."),
        403: errorResponse(`Missing \`${permission}\`.`),
        404: errorResponse(`No such ${kind} you may see.`),
        ...(archive
          ? { 409: errorResponse("Still in use (`archive.in_use`, with the reason).") }
          : {}),
      },
    }),
    handler: async (c: Context<AppEnv>) => {
      const { id } = paramsSchema.parse(c.req.param());
      const { archiveFor } = await import("./handle.ts");
      return c.json(await archiveFor(c, kind, id, archive), 200);
    },
  });
}

/** The archive and restore routes of one kind. */
export function archiveRoutes(kind: Kind): readonly ApiRoute[] {
  return [route(kind, true), route(kind, false)];
}
