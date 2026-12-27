/** `/settings/task-rules/$id` (CR-185): one rule, to change or to remove. */
import { Loading, Notice, toast } from "@ce/ui";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { APP_ROUTES } from "@ce/core/app-routes";
import { OFFERS_UPDATE } from "@ce/core/permissions";
import { useAges } from "../../../../lib/ages.ts";
import { PageHeader } from "../../../../components/layout/page-header.tsx";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { useHolds } from "../../../../lib/access.ts";
import { useTaskTypesStyles } from "../../../../styles/screens/task-types.ts";
import { useTaskTypes, type TaskType } from "../../../tasks/queries.ts";
import { ruleDraftOf } from "../components/draft.ts";
import { trw } from "../components/messages.ts";
import { RemoveRule } from "../components/remove-rule.tsx";
import { RuleForm } from "../components/rule-form.tsx";
import { useRuleChanges, useTaskRules, type TaskRule } from "../queries.ts";

export const Route = createFileRoute("/settings/task-rules/$id/")({
  component: TaskRuleScreen,
});

function EditRule({ rule, types }: { rule: TaskRule; types: readonly TaskType[] }) {
  const { age } = useAges();
  const { change } = useRuleChanges();
  const navigate = useNavigate();
  const holds = useHolds(OFFERS_UPDATE);
  // The version it was opened on: a change that came between is refused, not overwritten.
  const [opened] = useState(() => ({ draft: ruleDraftOf(rule), version: rule.version }));
  const path = { ruleId: rule.id };
  const done = (words: string) => ({
    onSuccess: () => {
      toast(words);
      void navigate({ to: APP_ROUTES.taskRules });
    },
  });
  return (
    <>
      <PageHeader
        back={<Link to={APP_ROUTES.taskRules}>{trw("back")}</Link>}
        title={rule.name}
        text={trw("edit.text", { date: age(rule.changedAt) })}
        actions={
          holds === true ? (
            <RemoveRule
              name={rule.name}
              busy={change.isPending}
              onRemove={() => {
                change.mutate(
                  { path, body: { version: opened.version, remove: true } },
                  done(trw("removed", { rule: rule.name })),
                );
              }}
            />
          ) : undefined
        }
      />
      {holds === false ? (
        <Notice>{trw("readOnly")}</Notice>
      ) : (
        <RuleForm
          first={opened.draft}
          types={types}
          action={trw("save")}
          busy={change.isPending}
          error={change.error}
          onSave={(content) => {
            change.mutate(
              { path, body: { ...content, version: opened.version } },
              done(trw("saved")),
            );
          }}
        />
      )}
    </>
  );
}

function TaskRuleScreen() {
  useTaskTypesStyles();
  const { id } = Route.useParams();
  const rules = useTaskRules();
  const types = useTaskTypes();
  const rule = rules.data?.items.find((each) => each.id === id);
  let body;
  if (rule !== undefined && types.data !== undefined)
    body = <EditRule key={id} rule={rule} types={types.data.items} />;
  else if (rules.isPending || types.isPending)
    body = <Loading shape="list" label={trw("loading")} />;
  else
    body = (
      <>
        <PageHeader
          back={<Link to={APP_ROUTES.taskRules}>{trw("back")}</Link>}
          title={trw("title")}
        />
        <ApiProblem
          area="tasks"
          error={rules.error ?? types.error ?? { code: "task_rule.not_found", correlationId: null }}
        />
      </>
    );
  return <div className="ce-app-page ce-settings">{body}</div>;
}
