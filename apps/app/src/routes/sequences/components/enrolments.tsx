/**
 * The enrolments part of a sequence's screen: the contacts moving through it
 * (loading, empty and error states), stopping one after asking, and the
 * form to enrol another in the current version.
 */
import { EmptyState, Loading, toast } from "@ce/ui";
import { useState } from "react";
import { CAMPAIGNS_LAUNCH } from "@ce/core/permissions";
import { useMailboxes } from "../../../lib/mailboxes.ts";
import { useHolds } from "../../../lib/access.ts";
import { StuckSends } from "../../campaigns/components/stuck-send.tsx";
import { ConfirmDialog } from "../../../components/confirm-dialog.tsx";
import { sqw } from "./messages.ts";
import { useEnrolments, type Enrolment, type Sequence, type SequenceChanges } from "../queries.ts";
import { EnrolForm } from "./enrol-form.tsx";
import { EnrollmentsTable } from "./enrollments-table.tsx";
import { NextPageButton } from "../../../components/next-page-button.tsx";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";

export interface EnrolmentsProps {
  sequence: Sequence;
  changes: Pick<SequenceChanges, "enrol" | "stop">;
}

export function Enrolments({ sequence, changes }: EnrolmentsProps) {
  const enrolments = useEnrolments(sequence.id);
  const mailboxes = useMailboxes();
  const [stopping, setStopping] = useState<Enrolment | null>(null);
  const known = mailboxes.data?.items ?? [];
  const may = useHolds(CAMPAIGNS_LAUNCH) !== false;
  // The key of the step being sent, as its campaign's counts name it (CR-226).
  const stuck = enrolments.items
    .filter((each) => each.needsALook)
    .map((each) => `${each.id}:${String(each.stepsSent + 1)}`);

  let body;
  if (enrolments.isPending)
    body = <Loading shape="list" label={sqw("sequences.enrolments.loading")} />;
  else if (enrolments.data === undefined)
    body = <ApiProblem area="sequences" error={enrolments.error} />;
  else if (enrolments.items.length === 0)
    body = (
      <EmptyState
        title={sqw("sequences.enrolments.emptyTitle")}
        text={sqw("sequences.enrolments.emptyText")}
      />
    );
  else
    body = (
      <EnrollmentsTable
        enrolments={enrolments.items}
        mailboxes={known}
        stepsOf={(version) => (version === sequence.version ? sequence.steps.length : null)}
        busy={changes.stop.isPending}
        end={
          // The form to add someone is under the list, so it does not read on by itself.
          <NextPageButton pages={enrolments} area="sequences" auto={false}>
            {sqw("sequences.enrolments.more")}
          </NextPageButton>
        }
        onStop={(enrolment) => {
          changes.stop.reset();
          setStopping(enrolment);
        }}
      />
    );

  return (
    <section className="ce-app-settings" aria-label={sqw("sequences.enrolments.heading")}>
      <h2 className="ui-title">{sqw("sequences.enrolments.heading")}</h2>
      <StuckSends keys={stuck} />
      {body}
      {may ? <EnrolForm sequence={sequence} mailboxes={known} enrol={changes.enrol} /> : null}
      <ConfirmDialog
        open={stopping !== null}
        onOpenChange={(open) => {
          if (!open) setStopping(null);
        }}
        title={sqw("sequences.enrolments.stopTitle", {
          who: stopping?.name ?? stopping?.email ?? "",
        })}
        text={sqw("sequences.enrolments.stopText")}
        confirmLabel={sqw("sequences.enrolments.stop")}
        caution
        busy={changes.stop.isPending}
        problem={<ApiProblem area="sequences" error={changes.stop.error} />}
        onConfirm={() => {
          if (stopping === null) return;
          const who = stopping.name ?? stopping.email;
          changes.stop.mutate(
            { path: { id: stopping.id } },
            {
              onSuccess: () => {
                setStopping(null);
                toast(sqw("sequences.enrolments.stopped", { who }));
              },
            },
          );
        }}
      />
    </section>
  );
}
