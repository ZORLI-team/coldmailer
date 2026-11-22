/**
 * The enrolments part of a sequence's screen: the contacts moving through it
 * (loading, empty and error states), stopping one after asking, and the
 * form to enrol another in the current version.
 */
import { EmptyState, Skeleton, toast } from "@ce/ui";
import { useState } from "react";
import { ConfirmDialog } from "../../../components/confirm-dialog.tsx";
import { t } from "../../../messages/index.ts";
import {
  useEnrolments,
  useSendingMailboxes,
  type Enrolment,
  type Sequence,
  type SequenceChanges,
} from "../queries.ts";
import { EnrolForm } from "./enrol-form.tsx";
import { EnrollmentsTable } from "./enrollments-table.tsx";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";

export interface EnrolmentsProps {
  sequence: Sequence;
  changes: Pick<SequenceChanges, "enrol" | "stop">;
}

export function Enrolments({ sequence, changes }: EnrolmentsProps) {
  const enrolments = useEnrolments(sequence.id);
  const mailboxes = useSendingMailboxes();
  const [stopping, setStopping] = useState<Enrolment | null>(null);
  const known = mailboxes.data?.items ?? [];

  let body;
  if (enrolments.isPending)
    body = (
      <Skeleton className="ce-app-skeleton--row" aria-label={t("sequences.enrolments.loading")} />
    );
  else if (enrolments.isError) body = <ApiProblem area="sequences" error={enrolments.error} />;
  else if (enrolments.data.items.length === 0)
    body = (
      <EmptyState
        title={t("sequences.enrolments.emptyTitle")}
        text={t("sequences.enrolments.emptyText")}
      />
    );
  else
    body = (
      <EnrollmentsTable
        enrolments={enrolments.data.items}
        mailboxes={known}
        stepsOf={(version) => (version === sequence.version ? sequence.steps.length : null)}
        busy={changes.stop.isPending}
        onStop={setStopping}
      />
    );

  return (
    <section className="ce-app-settings" aria-label={t("sequences.enrolments.heading")}>
      <h2 className="ui-title">{t("sequences.enrolments.heading")}</h2>
      {body}
      <ApiProblem area="sequences" error={changes.stop.error} />
      <EnrolForm sequence={sequence} mailboxes={known} enrol={changes.enrol} />
      <ConfirmDialog
        open={stopping !== null}
        onOpenChange={(open) => {
          if (!open) setStopping(null);
        }}
        title={t("sequences.enrolments.stopTitle", {
          who: stopping?.name ?? stopping?.email ?? "",
        })}
        text={t("sequences.enrolments.stopText")}
        confirmLabel={t("sequences.enrolments.stop")}
        caution
        busy={changes.stop.isPending}
        onConfirm={() => {
          if (stopping === null) return;
          const who = stopping.name ?? stopping.email;
          changes.stop.mutate(
            { path: { id: stopping.id } },
            {
              onSettled: () => {
                setStopping(null);
              },
              onSuccess: () => {
                toast(t("sequences.enrolments.stopped", { who }));
              },
            },
          );
        }}
      />
    </section>
  );
}
