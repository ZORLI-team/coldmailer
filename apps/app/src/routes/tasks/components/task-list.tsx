/**
 * The list of tasks (CR-185): the four groups with their counts, the type
 * to narrow to, and a row for each task that says why it stands there. The
 * group, the type, the page and the open task are all in the address.
 */
import {
  Button,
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
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { useTaskAgents, useTaskCounts, useTaskPage, useTaskTypes, type Task } from "../queries.ts";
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
}: {
  tasks: readonly Task[];
  search: TasksSearch;
  nameOf: PersonName;
}) {
  return (
    <ul className="ce-list ce-tasks__list" aria-label={tkw("title")}>
      {tasks.map((task) => {
        const chip = chipOf(task);
        return (
          <li key={task.id}>
            <ListRow
              asChild
              title={task.title}
              sub={whyOf(task, nameOf)}
              snippet={metaOf(task)}
              chips={<StatusChip tone={chip.tone}>{tkw(chip.label)}</StatusChip>}
              current={task.id === search.task}
            >
              <Link
                to={APP_ROUTES.tasks}
                search={{ ...search, task: task.id }}
                resetScroll={false}
              />
            </ListRow>
          </li>
        );
      })}
    </ul>
  );
}

function Pages({ search, page, next }: { search: TasksSearch; page: number; next: number | null }) {
  if (page === 1 && next === null) return null;
  const to = (target: number): TasksSearch => ({
    view: search.view,
    group: search.group,
    type: search.type,
    page: target === 1 ? undefined : target,
  });
  return (
    <nav aria-label={tkw("pages")} className="ce-tasks__pages">
      {page === 1 ? null : (
        <Button asChild>
          <Link to={APP_ROUTES.tasks} search={to(page - 1)}>
            {tkw("page.previous")}
          </Link>
        </Button>
      )}
      <span className="ui-small">{tkw("page", { page })}</span>
      {next === null ? null : (
        <Button asChild>
          <Link to={APP_ROUTES.tasks} search={to(next)}>
            {tkw("page.next")}
          </Link>
        </Button>
      )}
    </nav>
  );
}

function List({ search, nameOf }: { search: TasksSearch; nameOf: PersonName }) {
  const group = search.group ?? "needs_you";
  const page = search.page ?? 1;
  const tasks = useTaskPage(group, search.type, page);
  let body;
  if (tasks.isPending) body = <Loading shape="list" label={tkw("loading")} />;
  else if (tasks.isLoadingError) body = <ApiProblem area="tasks" error={tasks.error} />;
  else if (tasks.data.items.length === 0)
    body = <EmptyState title={tkw(`empty.${group}`)} text={tkw(`empty.${group}Text`)} />;
  else body = <Rows tasks={tasks.data.items} search={search} nameOf={nameOf} />;
  return (
    <>
      {body}
      {tasks.data === undefined ? null : (
        <Pages search={search} page={page} next={tasks.data.next} />
      )}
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
