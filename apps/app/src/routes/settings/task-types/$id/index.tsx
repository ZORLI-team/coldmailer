/** `/settings/task-types/$id` (CR-185): one task type, to change or to pause. */
import { Button, Loading, Notice, toast } from "@ce/ui";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { APP_ROUTES } from "@ce/core/app-routes";
import { DRAFTS_APPROVE, OFFERS_UPDATE } from "@ce/core/permissions";
import { useAges } from "../../../../lib/ages.ts";
import { PageHeader } from "../../../../components/layout/page-header.tsx";
import { ApiProblem, problemText } from "../../../../components/problem/api-problem.tsx";
import { useHolds } from "../../../../lib/access.ts";
import { useTaskTypesStyles } from "../../../../styles/screens/task-types.ts";
import {
  useAgentChanges,
  useTaskAgents,
  useTaskTypes,
  useTypeChanges,
  type TaskType,
} from "../../../tasks/queries.ts";
import { draftOf } from "../components/draft.ts";
import { ttw } from "../components/messages.ts";
import { TypeForm } from "../components/type-form.tsx";
import { TypeVersions } from "../components/type-versions.tsx";

export const Route = createFileRoute("/settings/task-types/$id/")({
  component: TaskTypeScreen,
});

function PauseType({ id }: { id: string }) {
  const pauses = useTaskAgents().data?.pauses.types;
  const { pause } = useAgentChanges();
  if (pauses === undefined) return null;
  const paused = pauses.includes(id);
  return (
    <Button
      busy={pause.isPending}
      variant={paused ? "secondary" : "caution"}
      disabled={pause.isPending}
      onClick={() => {
        pause.mutate(
          { body: { scope: "type", id, paused: !paused } },
          {
            onSuccess: () => {
              toast(ttw(paused ? "resumedDone" : "pausedDone"));
            },
            onError: (error) => {
              toast(ttw(paused ? "resumeFailed" : "pauseFailed"), {
                description: problemText(error, "tasks"),
              });
            },
          },
        );
      }}
    >
      {ttw(paused ? "resume" : "pause")}
    </Button>
  );
}

function EditType({ type, onRestored }: { type: TaskType; onRestored: () => void }) {
  const { age } = useAges();
  const { change } = useTypeChanges();
  const [unsaved, setUnsaved] = useState(false);
  const navigate = useNavigate();
  const pauses = useHolds(DRAFTS_APPROVE) === true;
  const readOnly = useHolds(OFFERS_UPDATE) === false;
  // The version it was opened on: a change that came between is refused, not overwritten.
  const [opened] = useState(() => ({ draft: draftOf(type), version: type.version }));
  return (
    <>
      <PageHeader
        back={<Link to={APP_ROUTES.taskTypes}>{ttw("back")}</Link>}
        title={type.name}
        text={ttw("edit.text", { date: age(type.changedAt), version: opened.version + 1 })}
        actions={pauses ? <PauseType id={type.id} /> : undefined}
      />
      {readOnly ? (
        <Notice>{ttw("readOnly")}</Notice>
      ) : (
        <TypeForm
          first={opened.draft}
          needed={type.needed}
          action={ttw("save")}
          busy={change.isPending}
          error={change.error}
          onDirty={setUnsaved}
          onSave={(content) => {
            change.mutate(
              { path: { typeId: type.id }, body: { ...content, version: opened.version } },
              {
                onSuccess: () => {
                  toast(ttw("saved"));
                  void navigate({ to: APP_ROUTES.taskTypes });
                },
              },
            );
          }}
        />
      )}
      <TypeVersions type={type} mayChange={!readOnly} unsaved={unsaved} onRestored={onRestored} />
    </>
  );
}

function TaskTypeScreen() {
  useTaskTypesStyles();
  const { id } = Route.useParams();
  const types = useTaskTypes();
  const type = types.data?.items.find((each) => each.id === id);
  // Going back to an earlier version starts the form anew, with that version's content.
  const [restored, setRestored] = useState(0);
  let body;
  if (type !== undefined)
    body = (
      <EditType
        key={`${id}:${String(restored)}`}
        type={type}
        onRestored={() => {
          setRestored((count) => count + 1);
        }}
      />
    );
  else if (types.isPending) body = <Loading shape="list" label={ttw("loading")} />;
  else
    body = (
      <>
        <PageHeader
          back={<Link to={APP_ROUTES.taskTypes}>{ttw("back")}</Link>}
          title={ttw("title")}
        />
        <ApiProblem
          area="tasks"
          error={types.error ?? { code: "task_type.not_found", correlationId: null }}
        />
      </>
    );
  return <div className="ce-app-page ce-settings">{body}</div>;
}
