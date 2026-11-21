/**
 * The persona agent (AC-F034-3, F-034 "Persona builder"): an Agents SDK
 * agent, one per person and persona (`client.ts`), that talks with the
 * person about who they sell to and keeps the persona draft. Each message
 * runs one turn (`turn.ts`) with two tools: `read_pages`, which reads the
 * product's or a named site's pages through Browser Run
 * (`tools/read-pages.ts`), and `update_draft`, which changes the draft
 * (`tools/update-draft.ts`). The model is reached only through the model
 * runner (`createModelRunner(modelsContextFor(env))`, CL-AI-01); pages are
 * quoted with `quoteUntrusted` (CL-AI-04). Nothing is saved as a persona
 * version until the person saves the draft from the editor; the routes are
 * in `./http/`. In hosted mode each turn is charged to the workspace's
 * credits (F-050, CR-069): held before the turn, settled at the Workers AI
 * tokens and Browser Run time it used; without enough credits the turn is
 * refused (402 `billing.insufficient_credits`) and the conversation stays.
 */
import { BILLING_PERSONA_TURN_CREDITS } from "@ce/core/constants";
import { AppError, isAppError, toAppError } from "@ce/core/errors";
import { newId } from "@ce/core/ids";
import { createLogger } from "@ce/core/logger";
import { parseWith } from "@ce/core/validation";
import { Agent } from "agents";
import { createModelRunner, modelsContextFor } from "../../features/models/index.ts";
import { offerPageFetch } from "../../features/offers/index.ts";
import { workerBilling, type Charge } from "../../platform/billing/index.ts";
import { setupSecretsOf } from "../../platform/setup/index.ts";
import { sendInputSchema, type SendResult } from "./client.ts";
import { PERSONA_AGENT_ERRORS } from "./errors.ts";
import { EMPTY_STATE, type BuilderState } from "./model.ts";
import { personaBuilderOverrides } from "./overrides.ts";
import { browserRunReader, fetchReader, type PageReader } from "./tools/read-pages.ts";
import { runTurn } from "./turn.ts";

export { PERSONA_AGENT_ERRORS } from "./errors.ts";

export class PersonaBuilder extends Agent<Cloudflare.Env, BuilderState> {
  override initialState: BuilderState = EMPTY_STATE;
  private answering = false;

  /** The conversation so far and the draft as the agent left it. */
  conversation(): BuilderState {
    return this.state;
  }

  /** Forgets the conversation and the draft. */
  reset(): BuilderState {
    this.setState(EMPTY_STATE);
    return this.state;
  }

  private reader(charge: Charge): PageReader {
    const { browser } = personaBuilderOverrides();
    const binding = browser === undefined ? (this.env.BROWSER ?? null) : browser;
    return binding === null
      ? fetchReader(offerPageFetch)
      : browserRunReader(charge.browser(binding));
  }

  private tools(correlationId: string, charge: Charge) {
    const overrides = personaBuilderOverrides();
    const now = overrides.now ?? Date.now;
    const masterKey = overrides.masterKey ?? setupSecretsOf(this.env).MASTER_KEY;
    const logger =
      overrides.logSink === undefined
        ? undefined
        : createLogger({ correlationId, sink: overrides.logSink, now });
    const models = modelsContextFor(
      { ...this.env, MASTER_KEY: masterKey },
      { correlationId, now, ...(logger === undefined ? {} : { logger }) },
    );
    return { runner: charge.runner(createModelRunner(models)), reader: this.reader(charge), now };
  }

  /** Runs one turn for the person's message; answers the conversation, or what failed. */
  async send(input: unknown): Promise<SendResult> {
    try {
      const parsed = parseWith(sendInputSchema, input, { source: "persona agent message" });
      if (this.answering) throw new AppError(PERSONA_AGENT_ERRORS.busy);
      this.answering = true;
      try {
        const work = {
          key: `persona:${parsed.correlationId}`,
          credits: BILLING_PERSONA_TURN_CREDITS,
          description: "Persona agent turn",
        };
        const next = await workerBilling().charge(parsed.workspaceId, work, (charge) =>
          runTurn(this.tools(parsed.correlationId, charge), this.state, parsed),
        );
        this.setState(next);
        return { ok: true, conversation: this.state };
      } finally {
        this.answering = false;
      }
    } catch (error) {
      const failure = toAppError(error);
      if (!isAppError(error))
        createLogger({
          correlationId: newId("cor"),
          sink: personaBuilderOverrides().logSink,
        }).error("persona agent turn failed", { code: failure.code });
      if (isAppError(error) && error.kind === "permanent" && error.code.startsWith("model."))
        return {
          ok: false,
          code: PERSONA_AGENT_ERRORS.replyFailed.code,
          details: { reason: error.code },
        };
      return { ok: false, code: failure.code, details: failure.details };
    }
  }
}
