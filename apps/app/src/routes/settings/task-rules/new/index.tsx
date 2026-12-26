/** `/settings/task-rules/new` (CR-185): a rule of the workspace's own, on once it is added. */
import { Loading, toast } from "@ce/ui";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { APP_ROUTES } from "@ce/core/app-routes";
import { PageHeader } from "../../../../components/layout/page-header.tsx";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { useTaskTypesStyles } from "../../../../styles/screens/task-types.ts";
import { useTaskTypes } from "../../../tasks/queries.ts";
import { ruleDraftOf } from "../components/draft.ts";
import { trw } from "../components/messages.ts";
import { RuleForm } from "../components/rule-form.tsx";
import { useRuleChanges } from "../queries.ts";

export const Route = createFileRoute("/settings/task-rules/new/")({
  component: NewRuleScreen,
});

function NewRuleScreen() {
  useTaskTypesStyles();
  const types = useTaskTypes();
  const { create } = useRuleChanges();
  const navigate = useNavigate();
  const [first] = useState(() => ruleDraftOf(null));
  let body;
  if (types.isPending) body = <Loading shape="list" label={trw("loading")} />;
  else if (types.isLoadingError) body = <ApiProblem area="tasks" error={types.error} />;
  else
    body = (
      <RuleForm
        first={first}
        types={types.data.items}
        action={trw("create")}
        busy={create.isPending}
        error={create.error}
        onSave={(content) => {
          create.mutate(
            { body: { ...content, on: true } },
            {
              onSuccess: ({ name }) => {
                toast(trw("created", { rule: name }));
                void navigate({ to: APP_ROUTES.taskRules });
              },
            },
          );
        }}
      />
    );
  return (
    <div className="ce-app-page ce-settings">
      <PageHeader
        back={<Link to={APP_ROUTES.taskRules}>{trw("back")}</Link>}
        title={trw("new.title")}
        text={trw("new.text")}
      />
      {body}
    </div>
  );
}
