/** `/settings/task-types/new` (CR-185): a task type of the workspace's own. */
import { toast } from "@ce/ui";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { APP_ROUTES } from "@ce/core/app-routes";
import { PageHeader } from "../../../../components/layout/page-header.tsx";
import { useTaskTypesStyles } from "../../../../styles/screens/task-types.ts";
import { useTypeChanges } from "../../../tasks/queries.ts";
import { draftOf } from "../components/draft.ts";
import { ttw } from "../components/messages.ts";
import { TypeForm } from "../components/type-form.tsx";

export const Route = createFileRoute("/settings/task-types/new/")({
  component: NewTaskTypeScreen,
});

function NewTaskTypeScreen() {
  useTaskTypesStyles();
  const { create } = useTypeChanges();
  const navigate = useNavigate();
  const [first] = useState(() => draftOf(null));
  return (
    <div className="ce-app-page ce-settings">
      <PageHeader
        back={<Link to={APP_ROUTES.taskTypes}>{ttw("back")}</Link>}
        title={ttw("new.title")}
        text={ttw("new.text")}
      />
      <TypeForm
        first={first}
        action={ttw("create")}
        busy={create.isPending}
        error={create.error}
        onSave={(content) => {
          create.mutate(
            { body: content },
            {
              onSuccess: ({ name }) => {
                toast(ttw("created", { type: name }));
                void navigate({ to: APP_ROUTES.taskTypes });
              },
            },
          );
        }}
      />
    </div>
  );
}
