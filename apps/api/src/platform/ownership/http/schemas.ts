/** The ownership API's request and answer schemas (F-013). */
import { z } from "@hono/zod-openapi";
import { RESOURCE_SCOPES, RESOURCE_STATES, RESOURCE_TYPE_KEYS } from "../resource-types.ts";
import { RESOURCE_ID, RESOURCES, type ResourceRow } from "../store.ts";
import type { VisibleResource } from "../visibility.ts";
import { listAnswer, listQuery, pagingQuery, itemFields } from "../../../http/lists/index.ts";

/** A BuildBase user id. */
const USER_ID = /^[0-9a-f]{24}$/;

const idText = z.string().regex(RESOURCE_ID);
const resourceType = z.enum(RESOURCE_TYPE_KEYS);
const userId = z.string().regex(USER_ID).openapi({ example: "64b7f0c2a1b2c3d4e5f60718" });

export const resourceParamsSchema = z.object({
  type: resourceType.openapi({ param: { name: "type", in: "path" } }),
  id: idText.openapi({
    param: { name: "id", in: "path" },
    example: "prs_01JD0000000000000000000000",
  }),
});

export const scopeBodySchema = z.strictObject({
  scope: z
    .enum(["personal", "shared"])
    .openapi({ description: "Personal: you only. Shared: every member." }),
});

export const transferBodySchema = z.strictObject({
  fromUserId: userId.openapi({ description: "The member who left." }),
  toUserId: userId.openapi({ description: "The member who receives their items." }),
});

const resourceSchema = z
  .object({
    type: z.string(),
    id: z.string(),
    scope: z.enum(RESOURCE_SCOPES),
    ownerId: z.string().nullable(),
    state: z.enum(RESOURCE_STATES),
  })
  .openapi("OwnedResource");

const visibleResourceSchema = resourceSchema
  .extend({
    access: z.enum(["full", "metadata", "audited"]).openapi({
      description:
        "full: everything. metadata: existence, health and counts only. audited: content readable by an admin, each read audited.",
    }),
  })
  .openapi("VisibleResource");

export const resourcePageSchema = listAnswer("ResourcePage", visibleResourceSchema, z.string());

export const RESOURCE_FIELDS = itemFields(visibleResourceSchema, { always: ["type", "id"] });
export const resourceQuerySchema = z.object({
  type: resourceType.openapi({ description: "The kind of resource to list." }),
  ...pagingQuery(RESOURCES),
  ...RESOURCE_FIELDS.query,
});

export const resourceAnswerSchema = z.object({ resource: resourceSchema });

const awaitingItemSchema = resourceSchema
  .extend({
    label: z.string().nullable().openapi({
      description:
        "A mailbox's address, or a persona's, offer's or provider app's name; null when its row is gone.",
    }),
  })
  .openapi("AwaitingItem");

export const transferPageSchema = listAnswer("TransferPage", awaitingItemSchema, z.string());

export const TRANSFER_FIELDS = itemFields(awaitingItemSchema, { always: ["type", "id"] });
export const transferQuerySchema = z.object(listQuery(RESOURCES, TRANSFER_FIELDS));

export const transferAnswerSchema = z.object({
  fromUserId: z.string(),
  toUserId: z.string(),
  items: z.array(resourceSchema),
});

export function resourceRecord(
  row: Pick<ResourceRow, "resourceType" | "resourceId" | "scope" | "ownerId" | "state">,
) {
  return {
    type: row.resourceType,
    id: row.resourceId,
    scope: row.scope,
    ownerId: row.ownerId,
    state: row.state,
  };
}

export function visibleRecord(resource: VisibleResource) {
  return { ...resourceRecord(resource), access: resource.access };
}
