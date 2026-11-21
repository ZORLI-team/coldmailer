/** A persona agent request that failed: what went wrong in words, with the reference to quote. */
import type { ApiError } from "@ce/client";
import { Notice } from "@ce/ui";
import { t, type MessageKey } from "../../../../messages/index.ts";
import { Problem } from "../problem.tsx";

const KNOWN: Readonly<Record<string, MessageKey>> = {
  "persona_agent.busy": "personas.agent.busy",
  "persona_agent.reply_failed": "personas.agent.replyFailed",
  "validation.invalid_input": "personas.agent.invalidDraft",
  "dependency.unavailable": "personas.agent.unavailable",
  "model.unavailable": "personas.agent.unavailable",
};

export function AgentProblem({ error }: { error: ApiError | null | undefined }) {
  if (error === null || error === undefined) return null;
  const known = KNOWN[error.code];
  if (known === undefined) return <Problem error={error} />;
  return (
    <Notice tone="caution" title={t("personas.problemTitle")} role="alert">
      {t(known)}
      {error.correlationId === null ? null : (
        <span className="ce-app-reference">
          {t("errors.reference", { id: error.correlationId })}
        </span>
      )}
    </Notice>
  );
}
