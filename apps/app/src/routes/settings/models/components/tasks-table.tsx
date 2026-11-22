/**
 * Each task's model for this workspace (AC-F026-1): a choice of the models
 * that can do the task, or the instance's default, and this month's calls.
 * Choosing saves the workspace's profile for the task; choosing the default
 * removes it.
 */
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableStack,
  toast,
} from "@ce/ui";
import { mow } from "./messages.ts";
import type { ModelChanges, ModelsOverview, TaskUse } from "../queries.ts";
import {
  choiceOf,
  DEFAULT_CHOICE,
  modelLabel,
  optionsFor,
  workspaceProfileOf,
  type ModelOption,
} from "./choices.ts";

interface TasksTableProps {
  overview: ModelsOverview;
  changes: Pick<ModelChanges, "saveProfile" | "removeProfile">;
}

function defaultLabel(overview: ModelsOverview, task: TaskUse): string {
  const uses = task.uses;
  if (uses === null) return mow("models.none");
  if (uses.source === "workspace") return mow("models.instanceDefault");
  return mow("models.instanceDefaultNamed", {
    model: modelLabel(overview, uses.provider, uses.model),
  });
}

export function TasksTable({ overview, changes }: TasksTableProps) {
  const busy = changes.saveProfile.isPending || changes.removeProfile.isPending;

  const choose = (task: TaskUse, value: string, options: readonly ModelOption[]) => {
    const name = mow(`models.task.${task.task}.title`);
    const onSuccess = () => {
      toast(mow("models.saved", { task: name }));
    };
    if (value === DEFAULT_CHOICE) {
      changes.removeProfile.mutate(
        { query: { level: "workspace", task: task.task } },
        { onSuccess },
      );
      return;
    }
    const option = options.find((each) => each.value === value);
    if (option === undefined) return;
    changes.saveProfile.mutate(
      {
        body: {
          level: "workspace",
          scopeId: null,
          task: task.task,
          provider: option.provider,
          model: option.model,
          capabilities: option.capabilities,
          keySource: option.keySource,
        },
      },
      { onSuccess },
    );
  };

  return (
    <Table>
      <TableCaption>{mow("models.caption")}</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>{mow("models.column.task")}</TableHead>
          <TableHead>{mow("models.column.model")}</TableHead>
          <TableHead>{mow("models.column.month")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {overview.tasks.map((task) => {
          const title = mow(`models.task.${task.task}.title`);
          const own = workspaceProfileOf(overview, task.task);
          const options = optionsFor(overview, task);
          const current = own === null ? DEFAULT_CHOICE : choiceOf(own);
          const listed =
            own === null || options.some((option) => option.value === current)
              ? options
              : [
                  ...options,
                  {
                    value: current,
                    label: modelLabel(overview, own.provider, own.model),
                    provider: own.provider,
                    model: own.model,
                    keySource: own.keySource,
                    capabilities: own.capabilities,
                  },
                ];
          return (
            <TableRow key={task.task}>
              <TableCell>
                <TableStack primary={title} secondary={mow(`models.task.${task.task}.text`)} />
              </TableCell>
              <TableCell>
                <Select
                  value={current}
                  disabled={busy}
                  onValueChange={(value) => {
                    choose(task, value, listed);
                  }}
                >
                  <SelectTrigger aria-label={mow("models.chooseFor", { task: title })}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={DEFAULT_CHOICE}>{defaultLabel(overview, task)}</SelectItem>
                    {listed.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </TableCell>
              <TableCell>{mow("models.calls", { count: task.calls })}</TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
