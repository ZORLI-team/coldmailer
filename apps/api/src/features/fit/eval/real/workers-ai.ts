/**
 * Staging's Workers AI for `pnpm eval:real`, outside the Worker: a binding
 * with the shape of the Worker's `AI` binding that runs each call through
 * Cloudflare's own Workers AI REST API (`/accounts/<id>/ai/run/<model>`)
 * with an API token from the person's shell. The Workers AI adapter then
 * talks to it exactly as it talks to the Worker's binding, so the models,
 * inputs and answers are staging's. The token is sent only to Cloudflare
 * and never printed.
 */
import type { WorkersAiBinding } from "@ce/adapters/models";
import { z } from "zod";
import { CLOUDFLARE_API } from "../../../../platform/cloudflare/api.ts";

export interface RestOptions {
  readonly accountId: string;
  readonly token: string;
  readonly fetch: (input: string, init: RequestInit) => Promise<Response>;
}

const answerSchema = z.object({
  success: z.boolean(),
  result: z.unknown().optional(),
  errors: z.array(z.object({ message: z.string() }).loose()).optional(),
});

export function restBinding(options: RestOptions): WorkersAiBinding {
  const account = encodeURIComponent(options.accountId);
  return {
    async run(model, inputs) {
      const response = await options.fetch(
        `${CLOUDFLARE_API}/accounts/${account}/ai/run/${model}`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${options.token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(inputs),
        },
      );
      const parsed = answerSchema.safeParse(await response.json().catch(() => null));
      if (!response.ok || !parsed.success || !parsed.data.success) {
        const said = parsed.success
          ? (parsed.data.errors ?? []).map((error) => error.message).join("; ")
          : "";
        throw new Error(
          `Workers AI answered ${String(response.status)}${said === "" ? "" : `: ${said}`}`,
        );
      }
      return parsed.data.result;
    },
  };
}
