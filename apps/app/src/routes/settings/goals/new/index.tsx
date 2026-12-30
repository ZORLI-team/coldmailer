/** `/settings/goals/new` (CR-255): a goal of the workspace's own. */
import { toast } from "@ce/ui";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { APP_ROUTES } from "@ce/core/app-routes";
import { useGoalChanges, useGoals } from "../../../../components/goals/queries.ts";
import { PageHeader } from "../../../../components/layout/page-header.tsx";
import { useTaskTypesStyles } from "../../../../styles/screens/task-types.ts";
import { draftOf, keyFor } from "../components/draft.ts";
import { GoalForm } from "../components/goal-form.tsx";
import { gow } from "../components/messages.ts";

export const Route = createFileRoute("/settings/goals/new/")({
  component: NewGoalScreen,
});

function NewGoalScreen() {
  useTaskTypesStyles();
  const { save } = useGoalChanges();
  const active = useGoals();
  const older = useGoals(true);
  const navigate = useNavigate();
  const [first] = useState(() => draftOf(null));
  return (
    <div className="ce-app-page ce-settings">
      <PageHeader
        back={<Link to={APP_ROUTES.goals}>{gow("back")}</Link>}
        title={gow("new.title")}
        text={gow("new.text")}
      />
      <GoalForm
        first={first}
        action={gow("create")}
        // A key that is taken would change that goal, so every goal is read first.
        busy={save.isPending || active.isPending || older.isPending}
        error={save.error ?? active.error ?? older.error}
        onSave={(body) => {
          if (!active.isSuccess || !older.isSuccess) return;
          const goals = [...active.data.items, ...older.data.items];
          const key = keyFor(body.name, new Set(goals.map((goal) => goal.key)), "goal");
          save.mutate(
            { path: { goal: key }, body },
            {
              onSuccess: ({ name }) => {
                toast(gow("created", { goal: name }));
                void navigate({ to: APP_ROUTES.goals });
              },
            },
          );
        }}
      />
    </div>
  );
}
