/**
 * The model runner (F-026): the only way features call a model (CL-AI-01).
 * Each call resolves its profile (AC-F026-1), refuses when the workspace's
 * monthly spend reached its cap, builds the provider through the registry
 * with the key its profile names, the instance's AI Gateway and the Worker's
 * Workers AI binding, and records tokens, latency, profile, prompt version
 * and estimated cost, answered or not (AC-F026-3). A structured answer is
 * validated with the caller's zod schema; an invalid one is asked again
 * MODEL_INVALID_OUTPUT_RETRIES times, then fails (CL-AI-03).
 */
import { catalogEntryOf, modelProviders } from "@ce/adapters/models";
import { MODEL_INVALID_OUTPUT_RETRIES } from "@ce/core/constants";
import { AppError, toAppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import {
  estimateCostMicros,
  MODEL_ERRORS,
  spendStatus,
  TASK_NEEDS,
  type ChatInput,
  type ChatOutput,
  type EmbedInput,
  type EmbedOutput,
  type ModelCapability,
  type ModelChoice,
  type ModelProvider,
  type ModelScope,
  type ModelTask,
  type ModelTokens,
} from "@ce/core/models";
import { z } from "zod";
import type { ModelsContext } from "./context.ts";
import { keyFor } from "./keys.ts";
import { resolveCall, type Resolved } from "./resolve.ts";
import { gatewayOf } from "./rules.ts";
import { recordUsage, spendRowsOf, totalCostMicros } from "./usage.ts";

export interface ModelCall {
  readonly workspaceId: Id<"ws">;
  readonly task: ModelTask;
  /** The version of the prompt file the caller used (CL-AI-02). */
  readonly promptVersion: string;
  readonly scope?: ModelScope | undefined;
  /** A model the request names for this call only (checked against the workspace's rules). */
  readonly request?: ModelChoice | null | undefined;
  readonly actor?: string | null | undefined;
  readonly correlationId: string;
}

export interface StructuredCall<Schema extends z.ZodType> extends ChatInput {
  readonly schemaName: string;
  readonly schema: Schema;
}

export interface Answer<Value> {
  readonly value: Value;
  readonly tokens: ModelTokens;
  readonly model: string;
  readonly provider: string;
}

export interface ModelRunner {
  chat(call: ModelCall, input: ChatInput): Promise<ChatOutput & { provider: string }>;
  structured<Schema extends z.ZodType>(
    call: ModelCall,
    input: StructuredCall<Schema>,
  ): Promise<Answer<z.output<Schema>>>;
  embed(call: ModelCall, input: EmbedInput): Promise<EmbedOutput & { provider: string }>;
}

const NO_TOKENS: ModelTokens = { input: 0, output: 0 };

function withDefaults<Input extends ChatInput>(input: Input, resolved: Resolved): Input {
  const { temperature, maxTokens } = resolved.profile;
  return {
    ...input,
    ...(input.temperature === undefined && temperature !== null ? { temperature } : {}),
    ...(input.maxTokens === undefined && maxTokens !== null ? { maxTokens } : {}),
  };
}

export function createModelRunner(context: ModelsContext): ModelRunner {
  async function prepare(call: ModelCall, using: ModelCapability) {
    const needs = [...new Set([...TASK_NEEDS[call.task], using])];
    const resolved = await resolveCall(context, { ...call, needs });
    const spent = totalCostMicros(
      await spendRowsOf(context, call.workspaceId, context.runtime.now()),
    );
    const status = spendStatus(spent, resolved.rules.monthlySpendCapUsd);
    if (status.reached)
      throw new AppError(MODEL_ERRORS.spendCapReached, {
        details: { task: call.task, capMicros: status.capMicros, spentMicros: spent },
      });
    const { profile } = resolved;
    const provider = modelProviders.create(profile.provider, {
      model: profile.model,
      key: await keyFor(context, call.workspaceId, profile.provider, profile.keySource),
      fetch: context.network.fetch,
      gateway: await gatewayOf(context),
      binding: context.binding,
    });
    const manifest = modelProviders.find(profile.provider);
    const pricing =
      profile.pricing ??
      (manifest === null ? null : catalogEntryOf(manifest, profile.model)?.pricing) ??
      null;
    return { resolved, provider, pricing };
  }

  /**
   * Records a call's usage. A failed write is logged and the answer kept
   * (CR-139): it was paid for, and asking again would pay twice.
   */
  async function keepUsage(call: ModelCall, entry: Parameters<typeof recordUsage>[1]) {
    try {
      await recordUsage(context, entry);
    } catch (error) {
      const { code, kind } = toAppError(error);
      context.logger.error("models.usage_not_recorded", { task: call.task, code, kind });
    }
  }

  /** Runs one provider call, recording it whether it answers or fails. */
  async function measured<Output extends { tokens: ModelTokens }>(
    call: ModelCall,
    prepared: Awaited<ReturnType<typeof prepare>>,
    run: (provider: ModelProvider) => Promise<Output>,
  ): Promise<Output> {
    const started = context.elapsed();
    let output: Output | null = null;
    let failure: AppError | null = null;
    try {
      output = await run(prepared.provider);
    } catch (error) {
      failure = toAppError(error);
    }
    const tokens = output?.tokens ?? NO_TOKENS;
    await keepUsage(call, {
      workspaceId: call.workspaceId,
      task: call.task,
      resolved: prepared.resolved,
      tokens,
      latencyMs: Math.max(0, context.elapsed() - started),
      costMicros: estimateCostMicros(tokens, prepared.pricing),
      promptVersion: call.promptVersion,
      outcome:
        failure === null
          ? "ok"
          : failure.code === MODEL_ERRORS.invalidOutput.code
            ? "invalid_output"
            : "failed",
      errorCode: failure?.code ?? null,
      actor: call.actor ?? null,
      correlationId: call.correlationId,
    });
    if (output === null) throw failure ?? new AppError(MODEL_ERRORS.unavailable);
    context.logger.info("models.call", {
      task: call.task,
      provider: prepared.resolved.profile.provider,
      level: prepared.resolved.level,
      inputTokens: tokens.input,
      outputTokens: tokens.output,
    });
    return output;
  }

  return {
    async chat(call, input) {
      const prepared = await prepare(call, "chat");
      const answer = await measured(call, prepared, (provider) =>
        provider.chat(withDefaults(input, prepared.resolved)),
      );
      return { ...answer, provider: prepared.provider.provider };
    },

    async structured(call, input) {
      const prepared = await prepare(call, "structured");
      const { schema, schemaName, ...chat } = input;
      const jsonSchema = z.toJSONSchema(schema) as Record<string, unknown>;
      for (let attempt = 0; ; attempt += 1) {
        try {
          return await measured(call, prepared, async (provider) => {
            const answer = await provider.structured({
              ...withDefaults(chat, prepared.resolved),
              schemaName,
              schema: jsonSchema,
            });
            const parsed = schema.safeParse(answer.value);
            if (!parsed.success)
              throw new AppError(MODEL_ERRORS.invalidOutput, {
                details: { reason: "schema", issues: parsed.error.issues.length },
              });
            return {
              ...answer,
              value: parsed.data,
              provider: provider.provider,
            };
          });
        } catch (error) {
          const invalid =
            error instanceof AppError && error.code === MODEL_ERRORS.invalidOutput.code;
          if (!invalid || attempt >= MODEL_INVALID_OUTPUT_RETRIES) throw error;
        }
      }
    },

    async embed(call, input) {
      const prepared = await prepare(call, "embed");
      const answer = await measured(call, prepared, (provider) => {
        if (provider.embed === undefined)
          throw new AppError(MODEL_ERRORS.noProfile, { details: { task: call.task } });
        return provider.embed(input);
      });
      return { ...answer, provider: prepared.provider.provider };
    },
  };
}
