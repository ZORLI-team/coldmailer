/**
 * The tasks as a board (CR-206): the four groups side by side, each with its
 * newest page of cards and its own scroll, so a person sees at once what
 * waits for them, what agents are doing, what is next and what is done.
 * Agents and decisions move a task, so cards open the task and are not
 * dragged.
 */
import { Loading, StatusChip, TextLink } from "@ce/ui";
import { Board, BoardCard, BoardColumn, type ChartTone } from "@ce/ui/views";
import { Link } from "@tanstack/react-router";
import { APP_ROUTES } from "@ce/core/app-routes";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { formatCount } from "../../../lib/format.ts";
import { useTaskCounts, useTaskPage, type Task } from "../queries.ts";
import { chipOf, countOf, isOverdue, metaOf, whyOf, type PersonName } from "./labels.ts";
import { tkw } from "./messages.ts";
import { TASK_GROUPS, type TaskGroup, type TasksSearch } from "./search-params.ts";

const TONE: Readonly<Record<TaskGroup, ChartTone>> = {
  needs_you: "waiting",
  in_progress: "accent",
  waiting: "neutral",
  done: "positive",
};

interface BoardProps {
  search: TasksSearch;
  nameOf: PersonName;
}

function Card({ task, search, nameOf }: BoardProps & { task: Task }) {
  const chip = chipOf(task);
  return (
    <li>
      <BoardCard
        asChild
        title={task.title}
        sub={whyOf(task, nameOf)}
        chips={
          <>
            <StatusChip tone={chip.tone}>{tkw(chip.label)}</StatusChip>
            {isOverdue(task) ? <StatusChip tone="critical">{tkw("overdue")}</StatusChip> : null}
          </>
        }
        meta={metaOf(task)}
        current={task.id === search.task}
      >
        <Link to={APP_ROUTES.tasks} search={{ ...search, task: task.id }} resetScroll={false} />
      </BoardCard>
    </li>
  );
}

function Column({ group, search, nameOf }: BoardProps & { group: TaskGroup }) {
  const tasks = useTaskPage(group, search.type, 1);
  const counts = useTaskCounts().data;
  // The counts are of every type.
  const count = search.type === undefined ? countOf(counts, group) : undefined;
  let body;
  if (tasks.isPending) body = <Loading shape="list" label={tkw("loading")} />;
  else if (tasks.isLoadingError) body = <ApiProblem area="tasks" error={tasks.error} />;
  else if (tasks.data.items.length === 0)
    body = <p className="ui-small">{tkw(`board.empty.${group}`)}</p>;
  else
    body = (
      <ul>
        {tasks.data.items.map((task) => (
          <Card key={task.id} task={task} search={search} nameOf={nameOf} />
        ))}
      </ul>
    );
  return (
    <BoardColumn
      title={tkw(`group.${group}`)}
      tone={TONE[group]}
      count={count === undefined ? undefined : formatCount(count)}
      foot={
        tasks.data === undefined || tasks.data.nextCursor === null ? null : (
          <TextLink asChild standalone size="small">
            <Link to={APP_ROUTES.tasks} search={{ view: "list", group, type: search.type }}>
              {tkw("board.rest")}
            </Link>
          </TextLink>
        )
      }
    >
      {body}
    </BoardColumn>
  );
}

export function TaskBoard({ search, nameOf }: BoardProps) {
  return (
    <Board aria-label={tkw("board")}>
      {TASK_GROUPS.map((group) => (
        <Column key={group} group={group} search={search} nameOf={nameOf} />
      ))}
    </Board>
  );
}
