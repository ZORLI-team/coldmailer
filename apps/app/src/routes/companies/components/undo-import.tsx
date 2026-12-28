/**
 * Undoing an import (CR-247): after asking once, the companies it added are
 * archived, and what came of it is said: how many left the list, and how
 * many stay because a campaign or a sequence uses them.
 */
import { Button, toast } from "@ce/ui";
import { CAMPAIGNS_LAUNCH } from "@ce/core/permissions";
import { useState } from "react";
import { ConfirmDialog } from "../../../components/confirm-dialog.tsx";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { formatCount } from "../../../lib/format.ts";
import { useHolds } from "../../../lib/access.ts";
import { useUndoImport, type ImportResult } from "../queries.ts";
import { cow } from "./messages.ts";

export function UndoImport({ result }: { result: ImportResult }) {
  const [asking, setAsking] = useState(false);
  const undo = useUndoImport();
  const may = useHolds(CAMPAIGNS_LAUNCH) !== false;
  if (!may || result.status === "running" || result.companiesAdded === 0) return null;
  return (
    <>
      <Button
        busy={undo.isPending}
        disabled={undo.isPending}
        onClick={() => {
          undo.reset();
          setAsking(true);
        }}
      >
        {cow("companies.undo.action")}
      </Button>
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={cow("companies.undo.title")}
        text={cow("companies.undo.text", {
          count: result.companiesAdded,
          shown: formatCount(result.companiesAdded),
        })}
        confirmLabel={cow("companies.undo.confirm")}
        caution
        busy={undo.isPending}
        problem={<ApiProblem area="companies" error={undo.error} />}
        onConfirm={() => {
          undo.mutate(result.id, {
            onSuccess: ({ archived, inUse }) => {
              setAsking(false);
              toast(cow("companies.undo.done", { count: archived, shown: formatCount(archived) }), {
                ...(inUse === 0
                  ? {}
                  : { description: cow("companies.undo.inUse", { count: inUse }) }),
              });
            },
          });
        }}
      />
    </>
  );
}
