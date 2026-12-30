/** `/settings/goals/$id` (CR-255): one goal, by its key, to change. */
import { Loading, Notice, toast } from "@ce/ui";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { APP_ROUTES } from "@ce/core/app-routes";
import { OFFERS_UPDATE } from "@ce/core/permissions";
import { useGoal, useGoalChanges, type Goal } from "../../../../components/goals/queries.ts";
import { PageHeader } from "../../../../components/layout/page-header.tsx";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { useHolds } from "../../../../lib/access.ts";
import { useTaskTypesStyles } from "../../../../styles/screens/task-types.ts";
import { draftOf } from "../components/draft.ts";
import { GoalForm } from "../components/goal-form.tsx";
import { gow } from "../components/messages.ts";

export const Route = createFileRoute("/settings/goals/$id/")({
  component: GoalScreen,
});

function EditGoal({ goal }: { goal: Goal }) {
  const { save } = useGoalChanges();
  const navigate = useNavigate();
  const [first] = useState(() => draftOf(goal));
  if (useHolds(OFFERS_UPDATE) === false) return <Notice>{gow("readOnly")}</Notice>;
  return (
    <GoalForm
      first={first}
      action={gow("save")}
      busy={save.isPending}
      error={save.error}
      onSave={(body) => {
        save.mutate(
          { path: { goal: goal.key }, body },
          {
            onSuccess: () => {
              toast(gow("saved"));
              void navigate({ to: APP_ROUTES.goals });
            },
          },
        );
      }}
    />
  );
}

function GoalScreen() {
  useTaskTypesStyles();
  const { id } = Route.useParams();
  const { goal, isPending, error } = useGoal(id);
  let body;
  if (goal !== undefined) body = <EditGoal key={id} goal={goal} />;
  else if (error !== null) body = <ApiProblem area="offers" error={error} />;
  else if (isPending) body = <Loading shape="list" label={gow("loading")} />;
  else body = <Notice tone="caution">{gow("notFound")}</Notice>;
  return (
    <div className="ce-app-page ce-settings">
      <PageHeader
        back={<Link to={APP_ROUTES.goals}>{gow("back")}</Link>}
        title={goal?.name ?? gow("title")}
        text={goal === undefined ? undefined : gow("edit.text")}
      />
      {body}
    </div>
  );
}
