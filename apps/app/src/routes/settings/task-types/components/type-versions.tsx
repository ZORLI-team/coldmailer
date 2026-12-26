/**
 * How a task type does (CR-185): its versions with what became of their
 * tasks, asking an agent to suggest a change, and going back to an earlier
 * version, which is saved as the next one.
 */
import { TASK_IMPROVE_AFTER, TASK_RESULTS_DAYS } from "@ce/core/constants";
import { APP_ROUTES } from "@ce/core/app-routes";
import {
  Button,
  Loading,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  toast,
} from "@ce/ui";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useAges } from "../../../../lib/ages.ts";
import { ConfirmDialog } from "../../../../components/confirm-dialog.tsx";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import {
  useTypeChanges,
  useTypeVersions,
  type TaskType,
  type TypeVersion,
} from "../../../tasks/queries.ts";
import { ttw } from "./messages.ts";

/** A share of the finished tasks; the number alone while there are too few to compare. */
const share = (count: number, finished: number): string =>
  finished < TASK_IMPROVE_AFTER
    ? String(count)
    : ttw("versions.share", { count, percent: Math.round((count / finished) * 100) });

interface VersionsProps extends TypeVersionsProps {
  items: readonly TypeVersion[];
}

function Versions({ type, mayChange, unsaved, onRestored, items }: VersionsProps) {
  const { age } = useAges();
  const { change } = useTypeChanges();
  const [asking, setAsking] = useState<TypeVersion | null>(null);
  const goBack = ({ version, content }: TypeVersion) => {
    change.mutate(
      { path: { typeId: type.id }, body: { ...content, version: type.version } },
      {
        onSuccess: () => {
          toast(ttw("versions.back.done", { version }));
          onRestored();
        },
      },
    );
  };
  return (
    <>
      <ApiProblem area="tasks" error={change.error} />
      <div className="ce-task-type__versions">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{ttw("versions.version")}</TableHead>
              <TableHead>{ttw("versions.finished")}</TableHead>
              <TableHead>{ttw("versions.changed")}</TableHead>
              <TableHead>{ttw("versions.turnedDown")}</TableHead>
              <TableHead>{ttw("versions.wentWrong")}</TableHead>
              <TableHead>{ttw("versions.action")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item) => (
              <TableRow key={item.version}>
                <TableCell>
                  {ttw("versions.since", {
                    version: item.version,
                    date: age(item.changedAt),
                  })}
                </TableCell>
                <TableCell>{item.finished}</TableCell>
                <TableCell>{share(item.changed, item.finished)}</TableCell>
                <TableCell>{share(item.turnedDown, item.finished)}</TableCell>
                <TableCell>{share(item.wentWrong, item.finished)}</TableCell>
                <TableCell>
                  {item.version === type.version ? (
                    ttw("versions.inUse")
                  ) : !mayChange ? null : (
                    <Button
                      size="sm"
                      aria-label={ttw("versions.back.label", { version: item.version })}
                      disabled={change.isPending}
                      onClick={() => {
                        // It starts the form anew, so typing there is asked about first (CR-226).
                        if (unsaved) setAsking(item);
                        else goBack(item);
                      }}
                    >
                      {ttw("versions.back")}
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <ConfirmDialog
        open={asking !== null}
        onOpenChange={(open) => {
          if (!open) setAsking(null);
        }}
        title={ttw("versions.back.title", { version: asking?.version ?? 0 })}
        text={ttw("versions.back.text")}
        confirmLabel={ttw("versions.back")}
        caution
        onConfirm={() => {
          if (asking !== null) goBack(asking);
          setAsking(null);
        }}
      />
    </>
  );
}

export interface TypeVersionsProps {
  type: TaskType;
  mayChange: boolean;
  /** The form above holds changes that are not saved. */
  unsaved: boolean;
  /** An earlier version is in use again. */
  onRestored: () => void;
}

/** The type that suggests changes; it does not look at itself. */
const IMPROVE_TYPE = "improve_type";

export function TypeVersions({ type, mayChange, unsaved, onRestored }: TypeVersionsProps) {
  const versions = useTypeVersions(type.id);
  const { improve } = useTypeChanges();
  const navigate = useNavigate();
  return (
    <section className="ce-task-type__part" aria-label={ttw("versions.title")}>
      <h2 className="ui-title">{ttw("versions.title")}</h2>
      <p>{ttw("versions.text", { days: TASK_RESULTS_DAYS, count: TASK_IMPROVE_AFTER })}</p>
      <ApiProblem area="tasks" error={improve.error ?? versions.error} />
      {mayChange && type.key !== IMPROVE_TYPE ? (
        <div>
          <Button
            busy={improve.isPending}
            onClick={() => {
              improve.mutate(
                { path: { typeId: type.id } },
                {
                  onSuccess: ({ task }) => {
                    toast(ttw("versions.asked"));
                    void navigate({ to: APP_ROUTES.tasks, search: { task: task.id } });
                  },
                },
              );
            }}
          >
            {ttw("versions.ask")}
          </Button>
        </div>
      ) : null}
      {versions.isPending ? <Loading shape="list" label={ttw("versions.loading")} /> : null}
      {versions.data === undefined ? null : (
        <Versions
          type={type}
          mayChange={mayChange}
          unsaved={unsaved}
          onRestored={onRestored}
          items={versions.data.items}
        />
      )}
    </section>
  );
}
