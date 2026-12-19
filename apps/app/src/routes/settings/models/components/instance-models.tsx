/**
 * The instance's model for each task (CR-145, audit finding R5; AC-F026-1):
 * what every workspace on this server falls back to ahead of the built-in
 * Workers AI default. Instance admins only; before this it was reachable
 * only over the API and MCP (`PUT`/`DELETE /v1/models/instance/profiles`).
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
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import type { ModelChanges, ModelsOverview, TaskUse } from "../queries.ts";
import {
  choiceOf,
  DEFAULT_CHOICE,
  listedOptions,
  workspaceProfileOf,
  type ModelOption,
} from "./choices.ts";
import { mow } from "./messages.ts";

interface InstanceModelsProps {
  overview: ModelsOverview;
  changes: Pick<ModelChanges, "saveInstanceProfile" | "removeInstanceProfile">;
}

export function InstanceModels({ overview, changes }: InstanceModelsProps) {
  const { saveInstanceProfile: save, removeInstanceProfile: remove } = changes;
  const busy = save.isPending || remove.isPending;

  const choose = (task: TaskUse, value: string, options: readonly ModelOption[]) => {
    const name = mow(`models.task.${task.task}.title`);
    const onSuccess = () => {
      toast(mow("models.instance.saved", { task: name }));
    };
    if (value === DEFAULT_CHOICE) {
      remove.mutate({ query: { task: task.task } }, { onSuccess });
      return;
    }
    const option = options.find((each) => each.value === value);
    if (option === undefined) return;
    save.mutate(
      {
        body: {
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
    <section className="ce-app-settings" aria-label={mow("models.instance.heading")}>
      <h2 className="ui-title">{mow("models.instance.heading")}</h2>
      <p className="ui-body">{mow("models.instance.text")}</p>
      <ApiProblem area="models" error={save.error ?? remove.error ?? null} />
      <Table>
        <TableCaption>{mow("models.instance.caption")}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>{mow("models.column.task")}</TableHead>
            <TableHead>{mow("models.instance.column")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {overview.tasks.map((task) => {
            const title = mow(`models.task.${task.task}.title`);
            const own = workspaceProfileOf(overview, task.task, "instance");
            const current = own === null ? DEFAULT_CHOICE : choiceOf(own);
            const listed = listedOptions(overview, task, own, "instance");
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
                    <SelectTrigger aria-label={mow("models.instance.chooseFor", { task: title })}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={DEFAULT_CHOICE}>
                        {mow("models.instance.builtIn")}
                      </SelectItem>
                      {listed.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </section>
  );
}
