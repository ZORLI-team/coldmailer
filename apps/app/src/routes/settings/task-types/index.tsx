/**
 * `/settings/task-types` (CR-185): what agents can be asked to do. The
 * types are data the workspace changes: each can be edited, switched off or
 * joined by a new one, and a paused type says so.
 */
import { Button, EmptyState, Loading, StatusChip, Switch, toast } from "@ce/ui";
import { createFileRoute, Link } from "@tanstack/react-router";
import { OFFERS_UPDATE } from "@ce/core/permissions";
import { APP_ROUTES } from "@ce/core/app-routes";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { useHolds } from "../../../lib/access.ts";
import { useTaskTypesStyles } from "../../../styles/screens/task-types.ts";
import { useTaskAgents, useTaskTypes, useTypeChanges, type TaskType } from "../../tasks/queries.ts";
import { SettingsHeader } from "../components/settings-header.tsx";
import { ttw } from "./components/messages.ts";
import { HoldingReply } from "./components/holding-reply.tsx";

export const Route = createFileRoute("/settings/task-types/")({
  component: TaskTypesScreen,
});

function summaryOf(type: TaskType): string {
  const count = type.fields.length;
  return ttw("summary", {
    approval: ttw(`approval.${type.approval}`),
    fields: count === 1 ? ttw("fields.one") : ttw("fields.many", { count }),
  });
}

const PRODUCT_WORK = [
  "read_reply",
  "answer_reply",
  "nudge_quiet",
  "research_company",
  "write_first_email",
  "check_win",
] as const;

/** Work the product hands to agents says what happens without them; other types are added by hand. */
function doneWord(on: boolean, key: string | null) {
  const work = PRODUCT_WORK.find((each) => each === key);
  if (work === undefined) return on ? "switchedOn" : "switchedOff";
  return on ? "agentsAgain" : (`off.${work}` as const);
}

function TypeRow({
  type,
  paused,
  changes,
  edits,
}: {
  type: TaskType;
  paused: boolean;
  changes: ReturnType<typeof useTypeChanges>;
  edits: boolean;
}) {
  const { id, name, on, version } = type;
  return (
    <li className="ce-app-settings__row">
      <span className="ce-app-settings__text">
        <span className="ce-app-settings__title">
          {name} {paused ? <StatusChip tone="caution">{ttw("paused")}</StatusChip> : null}
        </span>
        <span className="ui-small">{type.description}</span>
        <span className="ui-small">{summaryOf(type)}</span>
      </span>
      {edits ? (
        <span className="ce-task-types__actions">
          <Switch
            label={ttw("on")}
            aria-label={ttw("onOne", { type: name })}
            checked={on}
            disabled={changes.change.isPending}
            onCheckedChange={(next) => {
              changes.change.mutate(
                { path: { typeId: id }, body: { version, on: next } },
                {
                  onSuccess: () => {
                    toast(ttw(doneWord(next, type.key), { type: name }));
                  },
                },
              );
            }}
          />
          <Button asChild>
            <Link
              to={APP_ROUTES.taskType}
              params={{ id }}
              aria-label={ttw("editOne", { type: name })}
            >
              {ttw("edit")}
            </Link>
          </Button>
        </span>
      ) : null}
    </li>
  );
}

function TaskTypesScreen() {
  useTaskTypesStyles();
  const types = useTaskTypes();
  const paused = useTaskAgents().data?.pauses.types ?? [];
  const changes = useTypeChanges();
  const holds = useHolds(OFFERS_UPDATE);
  const edits = holds === true;

  let body;
  if (types.isPending) body = <Loading shape="list" label={ttw("loading")} />;
  else if (types.isLoadingError) body = <ApiProblem area="tasks" error={types.error} />;
  else if (types.data.items.length === 0)
    body = <EmptyState title={ttw("empty")} text={ttw("emptyText")} />;
  else
    body = (
      <>
        <p className="ui-small">{ttw("listText")}</p>
        <ul className="ce-app-settings__list" aria-label={ttw("list")}>
          {types.data.items.map((type) => (
            <TypeRow
              key={type.id}
              type={type}
              paused={paused.includes(type.id)}
              changes={changes}
              edits={edits}
            />
          ))}
        </ul>
      </>
    );
  return (
    <div className="ce-app-page ce-settings">
      <SettingsHeader
        title={ttw("title")}
        text={ttw("text")}
        actions={
          edits ? (
            <Button asChild variant="primary">
              <Link to={APP_ROUTES.newTaskType}>{ttw("add")}</Link>
            </Button>
          ) : undefined
        }
      />
      {holds === false ? <p className="ui-small">{ttw("readOnly")}</p> : null}
      <ApiProblem area="tasks" error={changes.change.error} />
      {body}
      <HoldingReply />
    </div>
  );
}
