/**
 * The shared model provider contract suite (F-026, CL-TEST-03): each model
 * adapter's contract test runs these checks over the fake model server from
 * `@ce/testing`, through the transport it really uses (AI Gateway's compat
 * endpoint, or a Workers AI binding over the fake). Every check gets a
 * fresh server.
 */
import { AppError } from "@ce/core/errors";
import type { ModelProvider } from "@ce/core/models";
import { MODEL_ERRORS } from "@ce/core/models";
import { createFakeModelServer, type FakeModelServer } from "@ce/testing/models";
import { describe, expect, it } from "vitest";

export interface ModelContractHarness {
  readonly name: string;
  /** Whether the adapter embeds text. */
  readonly embeds: boolean;
  /** Whether a scripted HTTP status reaches the adapter as that status (a binding only sees a throw). */
  readonly seesStatus: boolean;
  build(server: FakeModelServer): ModelProvider;
}

const ask = [
  { role: "system" as const, content: "You sort replies." },
  { role: "user" as const, content: "Can we talk on Tuesday?" },
];
const schema = {
  type: "object",
  properties: { intent: { type: "string" } },
  required: ["intent"],
  additionalProperties: false,
};

async function failure(call: Promise<unknown>): Promise<AppError> {
  const error: unknown = await call.then(
    () => null,
    (caught: unknown) => caught,
  );
  if (!(error instanceof AppError)) throw new Error("expected an AppError");
  return error;
}

export interface ContractCheck {
  readonly id: string;
  readonly title: string;
  run(server: FakeModelServer, harness: ModelContractHarness): Promise<void>;
}

export const MODEL_CONTRACT_CHECKS: readonly ContractCheck[] = Object.freeze([
  {
    id: "MODEL-01",
    title: "chat answers the model's text with its token counts",
    async run(server, harness) {
      server.reply({ match: "Tuesday", content: "Tuesday works." });
      const provider = harness.build(server);
      const answer = await provider.chat({ messages: ask });
      expect(answer.text).toBe("Tuesday works.");
      expect(answer.tokens.input).toBeGreaterThan(0);
      expect(answer.tokens.output).toBeGreaterThan(0);
      expect(answer.model).toBe(provider.model);
      expect(server.calls.at(-1)?.prompt).toBe("Can we talk on Tuesday?");
    },
  },
  {
    id: "MODEL-02",
    title: "structured asks for the schema and answers the JSON read",
    async run(server, harness) {
      server.reply({ content: { intent: "meeting_request" } });
      const answer = await harness
        .build(server)
        .structured({ messages: ask, schemaName: "triage", schema });
      expect(answer.value).toEqual({ intent: "meeting_request" });
      expect(JSON.stringify(server.calls.at(-1)?.body)).toContain('"json_schema"');
    },
  },
  {
    id: "MODEL-03",
    title: "a structured answer that is not JSON is model.invalid_output",
    async run(server, harness) {
      server.reply({ content: "Sure! It looks like a meeting request." });
      const error = await failure(
        harness.build(server).structured({ messages: ask, schemaName: "triage", schema }),
      );
      expect(error.code).toBe(MODEL_ERRORS.invalidOutput.code);
    },
  },
  {
    id: "MODEL-04",
    title: "a rate limit or server error is model.unavailable and retryable",
    async run(server, harness) {
      server.reply({ content: "", status: 429 });
      server.reply({ content: "", status: 503 });
      const provider = harness.build(server);
      for (const call of [provider.chat({ messages: ask }), provider.chat({ messages: ask })]) {
        const error = await failure(call);
        expect([error.code, error.kind]).toEqual([MODEL_ERRORS.unavailable.code, "retryable"]);
      }
    },
  },
  {
    id: "MODEL-05",
    title: "a refused key or unknown model is model.refused, not retried",
    async run(server, harness) {
      server.reply({ content: "", status: 401 });
      const error = await failure(harness.build(server).chat({ messages: ask }));
      const expected = harness.seesStatus ? MODEL_ERRORS.refused : MODEL_ERRORS.unavailable;
      expect(error.code).toBe(expected.code);
    },
  },
  {
    id: "MODEL-06",
    title: "embed answers one vector per text, in order, or is absent",
    async run(server, harness) {
      const provider = harness.build(server);
      if (!harness.embeds) {
        expect(Object.keys(provider)).not.toContain("embed");
        return;
      }
      if (provider.embed === undefined) throw new Error("the adapter embeds but has no embed");
      const answer = await provider.embed({ texts: ["first", "second"] });
      expect(answer.vectors).toHaveLength(2);
      expect(answer.vectors[0]).not.toEqual(answer.vectors[1]);
      expect(answer.tokens.input).toBeGreaterThan(0);
    },
  },
]);

/** Registers the suite for one adapter. */
export function describeModelProviderContract(harness: ModelContractHarness): void {
  describe(`${harness.name} model provider contract`, () => {
    for (const check of MODEL_CONTRACT_CHECKS)
      it(`AC-F026-2 ${check.id}: ${check.title}`, () =>
        check.run(createFakeModelServer(), harness));
  });
}
