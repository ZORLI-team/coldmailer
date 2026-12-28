/**
 * Who works on what (CR-185): the agents of late, their tasks and day, and the ways
 * to stop all, one's own or one. A pause gives out no new tasks and loses no work.
 */
import { Button, Loading, Notice, StatusChip, TextLink, toast } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useSaaSAuth } from "@buildbase/sdk/react";
import { DRAFTS_APPROVE } from "@ce/core/permissions";
import { APP_ROUTES } from "@ce/core/app-routes";
import { useAges } from "../../../lib/ages.ts";
import { ConfirmDialog } from "../../../components/confirm-dialog.tsx";
import { TwoWays } from "../../../components/guide/two-ways.tsx";
import { AGENT_PATH } from "../../../components/layout/app-nav.tsx";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { useHolds } from "../../../lib/access.ts";
import {
  useAgentChanges,
  useTaskAgents,
  useTaskTypes,
  type TaskAgent,
  type TaskType,
} from "../queries.ts";
import { AgentTypes } from "./agent-types.tsx";
import type { PersonName } from "./labels.ts";
import { tkw } from "./messages.ts";

type Pause = ReturnType<typeof useAgentChanges>["pause"];

/** Everything paused above a single agent, each with its way back. */
function Pauses({
  pauses,
  types,
  nameOf,
  decides,
  pause,
}: {
  pauses: { types: readonly string[]; people: readonly string[] };
  types: readonly TaskType[];
  nameOf: PersonName;
  decides: boolean;
  pause: Pause;
}) {
  const myId = useSaaSAuth().user?.id;
  const lines = [
    ...pauses.people.map((id) => ({
      scope: "person" as const,
      id,
      title:
        id === myId ? tkw("agents.minePaused") : tkw("agents.personPaused", { person: nameOf(id) }),
      text: tkw("agents.personPausedText"),
    })),
    ...pauses.types.map((id) => ({
      scope: "type" as const,
      id,
      title: tkw("agents.typePaused", {
        type: types.find((type) => type.id === id)?.name ?? tkw("form.type"),
      }),
      text: tkw("agents.typePausedText"),
    })),
  ];
  return lines.map(({ scope, id, title, text }) => (
    <Notice
      key={id}
      tone="caution"
      title={title}
      actions={
        decides ? (
          <Button
            disabled={pause.isPending}
            onClick={() => {
              pause.mutate({ body: { scope, id, paused: false } });
            }}
          >
            {tkw("agents.resume")}
          </Button>
        ) : undefined
      }
    >
      {text}
    </Notice>
  ));
}

const STATE_TONE = { working: "accent", idle: "positive", paused: "caution" } as const;

function AgentRow({
  agent,
  types,
  nameOf,
  decides,
  pause,
  onChoose,
}: {
  agent: TaskAgent;
  types: readonly TaskType[];
  nameOf: PersonName;
  decides: boolean;
  pause: Pause;
  onChoose: () => void;
}) {
  const { moment } = useAges();
  const myId = useSaaSAuth().user?.id;
  const { id, name, state, tasks, typeIds } = agent;
  const paused = agent.pausedAt !== null;
  const only = types.filter((type) => typeIds?.includes(type.id)).map((type) => type.name);
  return (
    <li className="ce-agent">
      <div className="ce-agent__head">
        <strong className="ce-agent__name">{name}</strong>
        <StatusChip tone={STATE_TONE[state]}>{tkw(`agents.state.${state}`)}</StatusChip>
      </div>
      {paused ? (
        <p className="ui-small">
          {agent.pausedBy === null
            ? tkw("agents.pausedBySystem")
            : tkw("agents.pausedByPerson", { person: nameOf(agent.pausedBy) })}
        </p>
      ) : null}
      {tasks.length === 0 ? null : (
        <div className="ce-agent__tasks">
          <span className="ui-small">{tkw("agents.working")}</span>
          <ul>
            {tasks.map((task) => (
              <li key={task.id}>
                <TextLink asChild standalone>
                  <Link
                    to={APP_ROUTES.tasks}
                    search={{ tab: "agents", task: task.id }}
                    resetScroll={false}
                  >
                    {task.title}
                  </Link>
                </TextLink>
              </li>
            ))}
          </ul>
        </div>
      )}
      {only.length === 0 ? null : (
        <p className="ui-small">{tkw("agents.onlyTypes", { types: only.join(", ") })}</p>
      )}
      <p className="ui-small ce-task__quiet">
        {[
          agent.userId === myId
            ? tkw("agents.ownerYou")
            : tkw("agents.owner", { person: nameOf(agent.userId) }),
          ...(agent.scheduled ? [tkw("agents.scheduled")] : []),
          tkw("agents.lastSeen", { time: moment(agent.lastSeenAt) }),
          tkw("agents.today", { done: agent.doneToday, back: agent.sentBackToday }),
        ].join(", ")}
      </p>
      {decides ? (
        <div className="ce-agent__actions">
          <Button
            size="sm"
            busy={
              pause.isPending &&
              pause.variables.body.scope === "agent" &&
              pause.variables.body.id === id
            }
            disabled={pause.isPending}
            aria-label={tkw(paused ? "agents.resumeOne" : "agents.pauseOne", { agent: name })}
            onClick={() => {
              pause.mutate({ body: { scope: "agent", id, paused: !paused } });
            }}
          >
            {tkw(paused ? "agents.resume" : "agents.pause")}
          </Button>
          <Button
            size="sm"
            variant="quiet"
            aria-label={tkw("agents.chooseOf", { agent: name })}
            onClick={onChoose}
          >
            {tkw("agents.choose")}
          </Button>
        </div>
      ) : null}
    </li>
  );
}

/** Pausing everything asks first; it is the one button that stops the whole team's agents. */
function PauseEverything({ paused, pause }: { paused: boolean; pause: Pause }) {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <Button
        variant={paused ? "primary" : "caution"}
        onClick={() => {
          setAsking(true);
        }}
      >
        {tkw(paused ? "agents.resumeAll" : "agents.pauseAll")}
      </Button>
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={tkw(paused ? "agents.resumeTitle" : "agents.pauseTitle")}
        text={tkw(paused ? "agents.resumeText" : "agents.pauseText")}
        confirmLabel={tkw(paused ? "agents.resumeAll" : "agents.pauseAll")}
        caution={!paused}
        busy={pause.isPending}
        onConfirm={() => {
          pause.mutate(
            { body: { scope: "workspace", paused: !paused } },
            {
              onSuccess: () => {
                toast(tkw(paused ? "agents.resumedAll" : "agents.pausedAll"));
              },
              onSettled: () => {
                setAsking(false);
              },
            },
          );
        }}
      />
    </>
  );
}

export function Agents({ nameOf }: { nameOf: PersonName }) {
  const agents = useTaskAgents();
  const types = useTaskTypes().data?.items ?? [];
  const decides = useHolds(DRAFTS_APPROVE) === true;
  const myId = useSaaSAuth().user?.id;
  const { pause, limit } = useAgentChanges();
  const [choosing, setChoosing] = useState<TaskAgent | null>(null);
  if (agents.isPending) return <Loading shape="list" label={tkw("agents.loading")} />;
  if (agents.isLoadingError) return <ApiProblem area="tasks" error={agents.error} />;
  const { items, pauses } = agents.data;
  const mine = items.some((agent) => agent.userId === myId);
  const minePaused = myId !== undefined && pauses.people.includes(myId);
  return (
    <>
      {pauses.workspace ? (
        <Notice tone="caution" title={tkw("paused")}>
          {tkw("pausedText")}
        </Notice>
      ) : null}
      <ApiProblem area="tasks" error={pause.error} />
      <Pauses pauses={pauses} types={types} nameOf={nameOf} decides={decides} pause={pause} />
      {decides ? (
        <div className="ce-agents__actions">
          <PauseEverything paused={pauses.workspace} pause={pause} />
          {mine && !minePaused ? (
            <Button
              disabled={pause.isPending}
              onClick={() => {
                pause.mutate({ body: { scope: "person", paused: true } });
              }}
            >
              {tkw("agents.pauseMine")}
            </Button>
          ) : null}
        </div>
      ) : null}
      {items.length === 0 ? (
        <TwoWays
          title={tkw("agents.empty")}
          text={tkw("agents.emptyText")}
          prompt={tkw("agents.prompt")}
          action={
            <Button asChild variant="primary">
              <Link to={AGENT_PATH}>{tkw("agents.connect")}</Link>
            </Button>
          }
        />
      ) : (
        <ul className="ce-agents" aria-label={tkw("agents.list")}>
          {items.map((agent) => (
            <AgentRow
              key={agent.id}
              agent={agent}
              types={types}
              nameOf={nameOf}
              decides={decides}
              pause={pause}
              onChoose={() => {
                limit.reset();
                setChoosing(agent);
              }}
            />
          ))}
        </ul>
      )}
      {choosing === null ? null : (
        <AgentTypes
          agent={choosing}
          types={types}
          limit={limit}
          onClose={() => {
            setChoosing(null);
          }}
        />
      )}
    </>
  );
}
