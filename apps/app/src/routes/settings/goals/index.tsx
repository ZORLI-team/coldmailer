/**
 * `/settings/goals` (CR-255): what outreach can be for. A few goals are
 * ready-made; the workspace changes them, archives them, or adds its own
 * for anything else.
 */
import { Button, Loading, StatusChip, toast } from "@ce/ui";
import { createFileRoute, Link } from "@tanstack/react-router";
import { APP_ROUTES } from "@ce/core/app-routes";
import { OFFERS_UPDATE } from "@ce/core/permissions";
import {
  useGoalChanges,
  useGoals,
  type Goal,
  type GoalChanges,
} from "../../../components/goals/queries.ts";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { useHolds } from "../../../lib/access.ts";
import { useTaskTypesStyles } from "../../../styles/screens/task-types.ts";
import { SettingsHeader } from "../components/settings-header.tsx";
import { gow } from "./components/messages.ts";

export const Route = createFileRoute("/settings/goals/")({
  component: GoalsScreen,
});

function summaryOf({ sells, wins }: Goal): string {
  const counted =
    wins.length === 0
      ? gow("summary.noWins")
      : gow("summary.wins", { wins: wins.map(({ name }) => name).join(", ") });
  return `${gow(sells ? "sells" : "sellsNot")}. ${counted}.`;
}

function GoalRow({ goal, changes, edits }: { goal: Goal; changes: GoalChanges; edits: boolean }) {
  const { key, name } = goal;
  const archived = goal.archivedAt !== null;
  const { archive, restore } = changes;
  const busy = [archive, restore].some(
    (each) => each.isPending && each.variables.path.goal === key,
  );
  return (
    <li className="ce-app-settings__row">
      <span className="ce-app-settings__text">
        <span className="ce-app-settings__title">
          {name}{" "}
          {goal.ready || archived ? null : <StatusChip tone="neutral">{gow("changed")}</StatusChip>}
        </span>
        <span className="ui-small">{gow("wanted", { want: goal.want })}</span>
        <span className="ui-small">{summaryOf(goal)}</span>
      </span>
      {edits ? (
        <span className="ce-task-types__actions">
          <Button
            variant="quiet"
            aria-label={gow(archived ? "restoreOne" : "archiveOne", { goal: name })}
            busy={busy}
            disabled={archive.isPending || restore.isPending}
            onClick={() => {
              (archived ? restore : archive).mutate(
                { path: { goal: key } },
                {
                  onSuccess: () => {
                    toast(gow(archived ? "restored" : "archived", { goal: name }));
                  },
                },
              );
            }}
          >
            {gow(archived ? "restore" : "archive")}
          </Button>
          {archived ? null : (
            <Button asChild>
              <Link
                to={APP_ROUTES.goal}
                params={{ id: key }}
                aria-label={gow("editOne", { goal: name })}
              >
                {gow("edit")}
              </Link>
            </Button>
          )}
        </span>
      ) : null}
    </li>
  );
}

function GoalsScreen() {
  useTaskTypesStyles();
  const active = useGoals();
  const older = useGoals(true).data?.items ?? [];
  const changes = useGoalChanges();
  const holds = useHolds(OFFERS_UPDATE);
  const edits = holds === true;
  const rows = (goals: readonly Goal[]) =>
    goals.map((goal) => <GoalRow key={goal.key} goal={goal} changes={changes} edits={edits} />);
  return (
    <div className="ce-app-page ce-settings">
      <SettingsHeader
        title={gow("title")}
        text={gow("text")}
        actions={
          edits ? (
            <Button asChild variant="primary">
              <Link to={APP_ROUTES.newGoal}>{gow("add")}</Link>
            </Button>
          ) : undefined
        }
      />
      {holds === false ? <p className="ui-small">{gow("readOnly")}</p> : null}
      <ApiProblem
        area="offers"
        title={gow("problem")}
        error={changes.archive.error ?? changes.restore.error}
      />
      {active.isPending ? <Loading shape="list" label={gow("loading")} /> : null}
      {active.isLoadingError ? <ApiProblem area="offers" error={active.error} /> : null}
      {active.data === undefined ? null : (
        <ul className="ce-app-settings__list" aria-label={gow("list")}>
          {rows(active.data.items)}
        </ul>
      )}
      {older.length === 0 ? null : (
        <section className="ce-app-settings" aria-labelledby="goals-archived">
          <h2 id="goals-archived" className="ui-title">
            {gow("archivedTitle")}
          </h2>
          <p className="ui-body">{gow("archivedText")}</p>
          <ul className="ce-app-settings__list" aria-labelledby="goals-archived">
            {rows(older)}
          </ul>
        </section>
      )}
    </div>
  );
}
