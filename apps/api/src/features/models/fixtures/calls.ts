/** Calls of the model runner shared by its Workers tests (fake keys only). */
import { AppError } from "@ce/core/errors";
import { newId, type Id } from "@ce/core/ids";
import { z } from "zod";
import { createModelRunner, type ModelCall } from "../run.ts";
import { modelsContext } from "./models.ts";

export const triageSchema = z.object({ intent: z.string(), confidence: z.number() });
export const messages = [
  { role: "system" as const, content: "Sort the reply." },
  { role: "user" as const, content: "Can we talk on Tuesday?" },
];
export const ANTHROPIC_KEY = "fake-anthropic-key-for-model-tests-9c1e";
export const admin = { actor: "admin", correlationId: newId("cor") };

export function callIn(workspaceId: Id<"ws">, overrides: Partial<ModelCall> = {}): ModelCall {
  return {
    workspaceId,
    task: "triage",
    promptVersion: "triage@1",
    correlationId: newId("cor"),
    ...overrides,
  };
}

export const triage = (call: ModelCall) =>
  createModelRunner(modelsContext()).structured(call, {
    messages,
    schemaName: "triage",
    schema: triageSchema,
  });

export async function failure(promise: Promise<unknown>): Promise<AppError> {
  const caught: unknown = await promise.then(
    () => null,
    (error: unknown) => error,
  );
  if (!(caught instanceof AppError)) throw new Error("expected an AppError");
  return caught;
}

export const choice = {
  capabilities: ["chat" as const, "structured" as const],
  temperature: null,
  maxTokens: null,
  pricing: null,
};
