/** Work that waits while no agent is running (CR-186), with the prompt that starts one. */
import { Button, Notice, TextLink } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { copyPrompt } from "../../../components/guide/agent-prompt.tsx";
import { AGENT_PATH, KEEP_RUNNING } from "../../../components/layout/app-nav.tsx";
import { useAges } from "../../../lib/ages.ts";
import { useTaskAgents } from "../queries.ts";
import { tkw } from "./messages.ts";

export function Nobody() {
  const agents = useTaskAgents().data;
  const { age } = useAges();
  const waiting = agents?.waiting ?? 0;
  const lastRun = agents?.lastScheduledAt ?? null;
  // While everything is paused, that notice says why nothing moves.
  if (waiting === 0 || agents?.pauses.workspace === true) return null;
  return (
    <Notice
      className="ce-tasks__nobody"
      tone="caution"
      title={tkw("nobody")}
      actions={
        <>
          <Button
            onClick={() => {
              copyPrompt(tkw("agents.prompt"));
            }}
          >
            {tkw("nobody.copy")}
          </Button>
          <TextLink asChild standalone>
            {agents?.connected === true ? (
              <Link to={AGENT_PATH} hash={KEEP_RUNNING}>
                {tkw(lastRun === null ? "nobody.schedule" : "nobody.checkSchedule")}
              </Link>
            ) : (
              <Link to={AGENT_PATH}>{tkw("agents.connect")}</Link>
            )}
          </TextLink>
        </>
      }
    >
      {tkw(waiting === 1 ? "nobody.one" : "nobody.many", { count: waiting })}
      {lastRun === null ? null : ` ${tkw("nobody.lastRun", { age: age(lastRun) })}`}
    </Notice>
  );
}
