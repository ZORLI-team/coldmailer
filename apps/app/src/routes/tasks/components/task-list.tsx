/**
 * The list of tasks (CR-185): the four groups with their counts, the type
 * to narrow to, and a row for each task that says why it stands there. The
 * group, the type and the open task are all in the address.
 */
import {
  EmptyState,
  FilterPill,
  FilterPillRow,
  ListRow,
  Loading,
  Notice,
  SegmentedControl,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  StatusChip,
} from "@ce/ui";
import { Link, useNavigate } from "@tanstack/react-router";
import { APP_ROUTES } from "@ce/core/app-routes";
import { useAges } from "../../../lib/ages.ts";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { useApiClient } from "@ce/client";
import { DRAFTS_APPROVE } from "@ce/core/permissions";
import { bulkAction, BulkBar } from "../../../components/bulk/bulk-bar.tsx";
import { PickRow } from "../../../components/bulk/pick.tsx";
import { NextPageButton } from "../../../components/next-page-button.tsx";
import { useHolds } from "../../../lib/access.ts";
import { useSelection, type Selection } from "../../../lib/selection.ts";
import {
  TASK_CHANGED,
  useTaskAgents,
  useTaskCounts,
  useTaskPages,
  useTaskTypes,
  type Task,
  type TaskAction,
} from "../queries.ts";
import { mayApproveTogether, mayCancel, mayTryAgainTogether } from "./actions.ts";
import { TASK_GROUPS, type TaskGroup, type TasksSearch, type TasksView } from "./search-params.ts";
import { chipOf, countOf, metaOf, whyOf, type PersonName } from "./labels.ts";
import { tkw } from "./messages.ts";
import { TaskBoard } from "./task-board.tsx";
import { keepView } from "./task-view.ts";

const ALL_TYPES = "all";

function Groups({ search, group }: { search: TasksSearch; group: TaskGroup }) {
  const navigate = useNavigate();
  const counts = useTaskCounts().data;
  return (
    <FilterPillRow aria-label={tkw("groups")}>
      {TASK_GROUPS.map((each) => (
        <FilterPill
          key={each}
          pressed={each === group}
          count={countOf(counts, each)}
          onClick={() => {
            void navigate({
              to: APP_ROUTES.tasks,
              search: {
                view: search.view,
                type: search.type,
                group: each === "needs_you" ? undefined : each,
              },
            });
          }}
        >
          {tkw(`group.${each}`)}
        </FilterPill>
      ))}
    </FilterPillRow>
  );
}

function ViewSwitch({ search, view }: { search: TasksSearch; view: TasksView }) {
  const navigate = useNavigate();
  return (
    <SegmentedControl
      label={tkw("view")}
      value={view}
      options={[
        { value: "list", label: tkw("view.list") },
        { value: "board", label: tkw("view.board") },
      ]}
      onValueChange={(next) => {
        keepView(next);
        void navigate({ to: APP_ROUTES.tasks, search: { view: next, type: search.type } });
      }}
    />
  );
}

function TypeFilter({ search }: { search: TasksSearch }) {
  const navigate = useNavigate();
  const types = useTaskTypes().data?.items ?? [];
  if (types.length < 2) return null;
  return (
    <Select
      value={search.type ?? ALL_TYPES}
      onValueChange={(value) => {
        void navigate({
          to: APP_ROUTES.tasks,
          search: {
            view: search.view,
            group: search.group,
            type: value === ALL_TYPES ? undefined : value,
          },
        });
      }}
    >
      <SelectTrigger aria-label={tkw("typeFilter")} className="ce-tasks__type">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL_TYPES}>{tkw("typeFilter.all")}</SelectItem>
        {types.map((type) => (
          <SelectItem key={type.id} value={type.id}>
            {type.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function Rows({
  tasks,
  search,
  nameOf,
  selection,
}: {
  tasks: readonly Task[];
  /** Null where nothing can be done with many at once. */
  selection: Selection<Task> | null;
  search: TasksSearch;
  nameOf: PersonName;
}) {
  const ages = useAges();
  return (
    <ul className="ce-list ce-tasks__list" aria-label={tkw("title")}>
      {tasks.map((task) => {
        const chip = chipOf(task);
        const row = (
          <ListRow
            asChild
            title={task.title}
            sub={whyOf(task, nameOf, ages)}
            snippet={metaOf(task, ages)}
            chips={<StatusChip tone={chip.tone}>{tkw(chip.label)}</StatusChip>}
            current={task.id === search.task}
          >
            <Link to={APP_ROUTES.tasks} search={{ ...search, task: task.id }} resetScroll={false} />
          </ListRow>
        );
        return (
          <li key={task.id}>
            {selection === null ? (
              row
            ) : (
              <PickRow selection={selection} row={task} name={task.title}>
                {row}
              </PickRow>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** What can be decided about many tasks at once: only what needs no reading of a result for a prospect. */
function TaskBar({ selection }: { selection: Selection<Task> }) {
  const client = useApiClient();
  const decide =
    (action: TaskAction) =>
    ({ id, version }: Task) =>
      client.call("decideTask", { path: { taskId: id }, body: { action, version } });
  return (
    <BulkBar
      selection={selection}
      nameOf={({ title }) => title}
      area="tasks"
      refresh={TASK_CHANGED}
      actions={[
        bulkAction<Task>({
          label: tkw("action.approve"),
          fits: mayApproveTogether,
          run: decide("approve"),
          done: (count) => tkw("bulk.approved", { count }),
        }),
        bulkAction<Task>({
          label: tkw("action.try_again"),
          fits: mayTryAgainTogether,
          run: decide("try_again"),
          done: (count) => tkw("bulk.tried", { count }),
        }),
        bulkAction<Task>({
          label: tkw("bulk.cancel"),
          fits: mayCancel,
          confirm: (count) => ({
            title: tkw("bulk.cancelTitle", { count }),
            text: tkw("bulk.cancelText"),
          }),
          run: decide("cancel"),
          done: (count) => tkw("bulk.cancelled", { count }),
        }),
      ]}
    />
  );
}

function List({ search, nameOf }: { search: TasksSearch; nameOf: PersonName }) {
  const group = search.group ?? "needs_you";
  const pages = useTaskPages(group, search.type);
  const counts = useTaskCounts().data;
  const decides = useHolds(DRAFTS_APPROVE) !== false;
  const selection = useSelection(
    pages.items,
    ({ id }) => id,
    (task) => mayApproveTogether(task) || mayTryAgainTogether(task) || mayCancel(task),
  );
  if (pages.isPending) return <Loading shape="list" label={tkw("loading")} />;
  if (pages.data === undefined) return <ApiProblem area="tasks" error={pages.error} />;
  if (pages.items.length === 0)
    return <EmptyState title={tkw(`empty.${group}`)} text={tkw(`empty.${group}Text`)} />;
  return (
    <>
      <Rows
        tasks={pages.items}
        search={search}
        nameOf={nameOf}
        selection={decides && group !== "done" ? selection : null}
      />
      <NextPageButton
        pages={pages}
        area="tasks"
        // The counts are of every type.
        total={search.type === undefined ? countOf(counts, group) : undefined}
      >
        {tkw("more")}
      </NextPageButton>
      <TaskBar selection={selection} />
    </>
  );
}

/** The tasks, as the list of one group or as a board of all four (CR-206). */
export function TaskList(props: { search: TasksSearch; view: TasksView; nameOf: PersonName }) {
  const { search, view, nameOf } = props;
  const paused = useTaskAgents().data?.pauses.workspace === true;
  return (
    <>
      {paused ? (
        <Notice tone="caution" title={tkw("paused")}>
          {tkw("pausedText")}
        </Notice>
      ) : null}
      <div className="ce-tasks__filters">
        <ViewSwitch search={search} view={view} />
        {view === "board" ? null : <Groups search={search} group={search.group ?? "needs_you"} />}
        <TypeFilter search={search} />
      </div>
      {view === "board" ? (
        <TaskBoard search={search} nameOf={nameOf} />
      ) : (
        <List search={search} nameOf={nameOf} />
      )}
    </>
  );
}
