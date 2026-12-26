/**
 * `/tasks` (CR-185): the work agents do. The first tab lists the tasks in
 * four groups, what needs a person first, or shows them as a board (CR-206); the second shows who works on
 * what, and pauses them. A task opens beside the list, at an address of its
 * own (`?task=`), where a person approves, sends back or takes over.
 */
import { Button } from "@ce/ui";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { APP_ROUTES } from "@ce/core/app-routes";
import { OFFERS_UPDATE } from "@ce/core/permissions";
import { ListPage } from "../../components/layout/list-page.tsx";
import { PageHeader } from "../../components/layout/page-header.tsx";
import { ScreenPart, ScreenTabs, type ScreenTab } from "../../components/layout/screen-tabs.tsx";
import { useHolds } from "../../lib/access.ts";
import { usePersonName } from "../../lib/team-members.ts";
import { useTasksStyles } from "../../styles/screens/tasks.ts";
import { AddTask } from "./components/add-task.tsx";
import { Agents } from "./components/agents.tsx";
import { tkw } from "./components/messages.ts";
import { Nobody } from "./components/nobody.tsx";
import { TaskList } from "./components/task-list.tsx";
import { keptView } from "./components/task-view.ts";
import { TaskSheet } from "./components/task-sheet.tsx";
import { parseTasksSearch, type TasksTab } from "./components/search-params.ts";

export const Route = createFileRoute("/tasks/")({
  validateSearch: parseTasksSearch,
  component: TasksScreen,
});

const TABS: readonly ScreenTab<TasksTab>[] = [
  { id: "list", label: tkw("tab.list") },
  { id: "agents", label: tkw("tab.agents") },
];

function TasksScreen() {
  useTasksStyles();
  const search = Route.useSearch();
  const navigate = useNavigate();
  const adds = useHolds(OFFERS_UPDATE) === true;
  const nameOf = usePersonName({ you: tkw("you"), someone: tkw("someone") });
  const [adding, setAdding] = useState(false);
  const tab = search.tab ?? "list";
  const view = search.view ?? keptView();
  const show = (task: string | undefined) => {
    void navigate({ to: APP_ROUTES.tasks, search: { ...search, task }, resetScroll: false });
  };
  return (
    <ListPage className="ce-tasks" fill={tab === "list" && view === "board"}>
      <PageHeader
        title={tkw("title")}
        text={tkw("text")}
        actions={
          adds ? (
            <Button
              variant="primary"
              onClick={() => {
                setAdding(true);
              }}
            >
              {tkw("add")}
            </Button>
          ) : undefined
        }
      />
      <ScreenTabs label={tkw("parts")} tabs={TABS} open={tab} />
      <Nobody />
      <ScreenPart shown>
        {tab === "list" ? (
          <TaskList search={search} view={view} nameOf={nameOf} />
        ) : (
          <Agents nameOf={nameOf} />
        )}
      </ScreenPart>
      {search.task === undefined ? null : (
        <TaskSheet
          id={search.task}
          nameOf={nameOf}
          typeId={search.type}
          onClose={() => {
            show(undefined);
          }}
          onOpen={show}
        />
      )}
      {adding ? (
        <AddTask
          onClose={() => {
            setAdding(false);
          }}
        />
      ) : null}
    </ListPage>
  );
}
