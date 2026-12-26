/**
 * `/settings/task-rules` (CR-185): when something happens, add these tasks.
 * Every workspace starts with ready-made rules, all switched off; each row
 * says what the rule does and what came of it last.
 */
import { Button, EmptyState, Loading, Switch, toast } from "@ce/ui";
import { createFileRoute, Link } from "@tanstack/react-router";
import { OFFERS_UPDATE } from "@ce/core/permissions";
import { APP_ROUTES } from "@ce/core/app-routes";
import { useAges } from "../../../lib/ages.ts";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { useHolds } from "../../../lib/access.ts";
import { useTaskTypesStyles } from "../../../styles/screens/task-types.ts";
import { SettingsHeader } from "../components/settings-header.tsx";
import { trw } from "./components/messages.ts";
import { activityOf, summaryOf } from "./components/summary.ts";
import { useRuleChanges, useTaskRules, type TaskRule } from "./queries.ts";

export const Route = createFileRoute("/settings/task-rules/")({
  component: TaskRulesScreen,
});

function RuleRow({
  rule,
  changes,
  edits,
}: {
  rule: TaskRule;
  changes: ReturnType<typeof useRuleChanges>;
  edits: boolean;
}) {
  const { id, name, on, version } = rule;
  const activity = activityOf(rule, useAges());
  return (
    <li className="ce-app-settings__row">
      <span className="ce-app-settings__text">
        <span className="ce-app-settings__title">{name}</span>
        <span className="ui-small">{summaryOf(rule)}</span>
        {activity === null ? null : <span className="ui-small">{activity}</span>}
      </span>
      {edits ? (
        <span className="ce-task-types__actions">
          <Switch
            label={trw(on ? "on" : "off")}
            aria-label={trw("onOne", { rule: name })}
            checked={on}
            disabled={changes.change.isPending}
            onCheckedChange={(next) => {
              changes.change.mutate(
                { path: { ruleId: id }, body: { version, on: next } },
                {
                  onSuccess: () => {
                    toast(trw(next ? "switchedOn" : "switchedOff", { rule: name }));
                  },
                },
              );
            }}
          />
          <Button asChild>
            <Link
              to={APP_ROUTES.taskRule}
              params={{ id }}
              aria-label={trw("editOne", { rule: name })}
            >
              {trw("edit")}
            </Link>
          </Button>
        </span>
      ) : null}
    </li>
  );
}

function TaskRulesScreen() {
  useTaskTypesStyles();
  const rules = useTaskRules();
  const changes = useRuleChanges();
  const holds = useHolds(OFFERS_UPDATE);
  const edits = holds === true;

  let body;
  if (rules.isPending) body = <Loading shape="list" label={trw("loading")} />;
  else if (rules.isLoadingError) body = <ApiProblem area="tasks" error={rules.error} />;
  else if (rules.data.items.length === 0)
    body = <EmptyState title={trw("empty")} text={trw("emptyText")} />;
  else
    body = (
      <>
        <p className="ui-small">{trw("listText")}</p>
        <ul className="ce-app-settings__list" aria-label={trw("list")}>
          {rules.data.items.map((rule) => (
            <RuleRow key={rule.id} rule={rule} changes={changes} edits={edits} />
          ))}
        </ul>
      </>
    );
  return (
    <div className="ce-app-page ce-settings">
      <SettingsHeader
        title={trw("title")}
        text={trw("text")}
        actions={
          edits ? (
            <Button asChild variant="primary">
              <Link to={APP_ROUTES.newTaskRule}>{trw("add")}</Link>
            </Button>
          ) : undefined
        }
      />
      {holds === false ? <p className="ui-small">{trw("readOnly")}</p> : null}
      <ApiProblem area="tasks" error={changes.change.error} />
      {body}
    </div>
  );
}
