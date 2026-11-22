/** Answers of the provisioning routes (T-078). */
import { z } from "@hono/zod-openapi";

export const backfillAnswerSchema = z
  .strictObject({
    /** Workspaces this run provisioned, each with one `workspace.provisioned`. */
    provisioned: z.number().int().nonnegative(),
    /** Listed workspaces left unchanged: already provisioned, archived, or provisioned meanwhile. */
    skipped: z.number().int().nonnegative(),
  })
  .openapi("ProvisioningBackfill");
