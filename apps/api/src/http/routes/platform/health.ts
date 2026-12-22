/**
 * `GET /health`: public liveness check. On a Worker with its bindings it also
 * says whether first-run setup is complete (T-072), so the person who
 * deployed knows when to open the setup page, and whether MASTER_KEY opens
 * the vault (CR-023), naming the problem by code, never a value. It reads
 * state only: it never issues the setup code. The Worker being up is the
 * 200; a vault problem is reported in the body, as the setup page does.
 */
import { createRoute, z } from "@hono/zod-openapi";
import type { WorkerBindings } from "../../../config/index.ts";
import { workerSecretsOf } from "../../../config/index.ts";
import { createEventRuntime } from "../../../events/runtime.ts";
import { isSetUp, setupOf } from "../../../platform/setup/index.ts";
import { checkVaultHealth } from "../../../platform/vault/index.ts";
import { defineRoute, PUBLIC } from "../../registry.ts";

const setupHealthSchema = z
  .strictObject({
    status: z.enum(["required", "complete"]).openapi({
      description: "`required` until BuildBase details are saved on the setup page.",
    }),
    adminClaimed: z.boolean().openapi({ description: "Whether the first admin has signed in." }),
  })
  .openapi("SetupHealth");

const vaultHealthSchema = z
  .union([
    z.strictObject({ status: z.literal("ok") }),
    z.strictObject({
      status: z.literal("error"),
      code: z.string().openapi({ example: "vault.master_key_missing" }),
      message: z.string(),
    }),
  ])
  .openapi("VaultHealthStatus", {
    description: "Whether MASTER_KEY is set, well formed and opens the vault.",
  });

export const healthSchema = z
  .object({
    status: z.literal("ok"),
    setup: setupHealthSchema.optional(),
    vault: vaultHealthSchema.optional(),
  })
  .openapi("Health", {
    description:
      "The Worker is up; with its bindings, where first-run setup stands and whether the vault opens.",
  });

type Health = z.infer<typeof healthSchema>;

/** The Worker's bindings, or null when it runs without them (the HTTP layer's own tests). */
function bindingsOf(env: Partial<WorkerBindings>): WorkerBindings | null {
  return typeof env.DB === "object" && typeof env.CACHE === "object"
    ? (env as WorkerBindings)
    : null;
}

export const healthRoute = defineRoute({
  permission: PUBLIC,
  route: createRoute({
    method: "get",
    path: "/health",
    operationId: "getHealth",
    tags: ["platform"],
    summary: "Liveness check, with setup and vault status",
    responses: {
      200: {
        description: "The Worker is up.",
        content: { "application/json": { schema: healthSchema } },
      },
    },
  }),
  handler: async (c) => {
    c.header("Cache-Control", "no-store");
    const bindings = bindingsOf(c.env);
    if (bindings === null) return c.json({ status: "ok" as const } satisfies Health, 200);
    const env = { ...c.env, ...bindings };
    const vaultEnv = { MASTER_KEY: workerSecretsOf(env).MASTER_KEY };
    const [{ state }, vault] = await Promise.all([
      setupOf(env, c.get("logger")).store.read(),
      checkVaultHealth({ db: createEventRuntime(env).db, env: vaultEnv }),
    ]);
    const body: Health = {
      status: "ok",
      setup: {
        status: isSetUp(state) ? "complete" : "required",
        adminClaimed: state.instanceAdmins.length > 0,
      },
      vault:
        vault.status === "ok"
          ? { status: "ok" }
          : { status: "error", code: vault.code, message: vault.message },
    };
    return c.json(body, 200);
  },
});
