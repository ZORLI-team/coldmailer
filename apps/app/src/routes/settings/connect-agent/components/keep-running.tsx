/**
 * "Keep it running" (CR-253): how each app starts the agent by itself on a
 * schedule, with the prompt every run starts from, and when a scheduled run
 * was last here. The product runs no agent of its own (D-027), so the
 * schedule lives in the person's AI app; only its visits are known here.
 */
import { useListTaskAgents } from "@ce/client";
import { TASK_SCREEN_REFRESH_SECONDS } from "@ce/core/constants";
import { MS_PER_SECOND } from "@ce/core/time";
import { Button, StatusChip } from "@ce/ui";
import { copyPrompt } from "../../../../components/guide/agent-prompt.tsx";
import { KEEP_RUNNING } from "../../../../components/layout/app-nav.tsx";
import { useAges } from "../../../../lib/ages.ts";
import { useArriveAt } from "../../../../lib/arrive-at.ts";
import { useWorkspaceChosen } from "../../../../lib/workspace-chosen.ts";
import { t } from "../../../../messages/index.ts";
import type { Client } from "./clients.tsx";
import { aw } from "./messages.ts";

/** Where each app keeps its schedules; the others have no address of their own. */
const SCHEDULES = {
  claude: "https://claude.ai/scheduled-task",
  chatgpt: null,
  cursor: null,
  other: null,
} as const satisfies Record<Client, string | null>;

function LastRun() {
  const { age } = useAges();
  // Read again while the screen is open, so the first run shows as it comes.
  const agents = useListTaskAgents(
    {},
    {
      enabled: useWorkspaceChosen(),
      refetchInterval: TASK_SCREEN_REFRESH_SECONDS * MS_PER_SECOND,
    },
  );
  if (agents.data === undefined) return null;
  const { lastScheduledAt } = agents.data;
  return lastScheduledAt === null ? (
    <StatusChip tone="neutral">{aw("keep.never")}</StatusChip>
  ) : (
    <StatusChip tone="positive">{aw("keep.last", { age: age(lastScheduledAt) })}</StatusChip>
  );
}

export function KeepRunning({ client }: { client: Client }) {
  useArriveAt(KEEP_RUNNING, true);
  const schedules = SCHEDULES[client];
  const prompt = aw("keep.prompt");
  return (
    <section id={KEEP_RUNNING} className="ce-agent__keep" aria-labelledby="agent-keep-heading">
      <div className="ce-agent__card-head">
        <h3 id="agent-keep-heading" className="ui-heading">
          {aw("keep.heading")}
        </h3>
        <span role="status">
          <LastRun />
        </span>
      </div>
      <p className="ui-small ce-agent__muted">{aw("keep.text")}</p>
      <ol className="ce-agent__steps ce-agent__keep-steps">
        <li>
          <strong>{aw(`keep.${client}.1`)}</strong>
          <span className="ui-small ce-agent__muted">{aw(`keep.${client}.1.hint`)}</span>
        </li>
        <li>
          <strong>{aw(`keep.${client}.2`)}</strong>
          <span className="ui-small ce-agent__muted">{aw(`keep.${client}.2.hint`)}</span>
        </li>
        <li>
          <strong>{aw("keep.paste")}</strong>
          <code className="ce-agent__try">{prompt}</code>
          <Button
            variant="secondary"
            onClick={() => {
              copyPrompt(prompt);
            }}
          >
            {aw("keep.copy")}
          </Button>
        </li>
        <li>
          <strong>{aw("keep.check")}</strong>
          <span className="ui-small ce-agent__muted">{aw("keep.check.hint")}</span>
        </li>
      </ol>
      {schedules === null ? null : (
        <Button asChild variant="secondary" className="ce-agent__keep-open">
          <a href={schedules} target="_blank" rel="noreferrer noopener">
            {aw("keep.claude.open")} <span className="ce-sr-only">{t("link.newTab")}</span>
          </a>
        </Button>
      )}
    </section>
  );
}
