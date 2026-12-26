/** Where a group of first emails stands (CR-185), and what the person may do about it now. */
import { Button, Notice, TextLink } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { DRAFTS_APPROVE } from "@ce/core/permissions";
import { APP_ROUTES } from "@ce/core/app-routes";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { SendEstimate } from "../../../../components/waiting/send-estimate.tsx";
import { ownTimeZone } from "../../../../lib/time-zones.ts";
import { useHolds } from "../../../../lib/access.ts";
import { useGroupChanges, type EmailGroup, type GroupChanges } from "../../queries.ts";
import { rw } from "../messages.ts";
import { ReasonForm } from "./reason-form.tsx";

interface PartProps {
  group: EmailGroup;
  changes: GroupChanges;
}

function ApproveRest({ group, changes: { approve } }: PartProps) {
  const { edited, rest } = group.counts;
  return (
    <>
      {edited === 0 ? (
        <p>{rw("group.ready")}</p>
      ) : (
        <Notice title={rw("group.editedTitle", { count: edited })}>{rw("group.editedText")}</Notice>
      )}
      <SendEstimate campaignId={group.campaignId} count={rest} timeZone={ownTimeZone()} />
      <Button
        variant="primary"
        busy={approve.isPending}
        onClick={() => {
          approve.mutate({
            path: { id: group.id },
            body: edited === 0 ? {} : { editsOnlyThere: true },
          });
        }}
      >
        {rw(edited === 0 ? "group.approveRest" : "group.approveEdited", { count: rest })}
      </Button>
    </>
  );
}

/** Stopping what is left of a group, with why (CR-222: also while the rest is being approved). */
function Stop({ group, changes }: PartProps) {
  const [stopping, setStopping] = useState(false);
  if (!stopping)
    return (
      <Button
        onClick={() => {
          setStopping(true);
        }}
      >
        {rw("group.stop")}
      </Button>
    );
  return (
    <ReasonForm
      label={rw("group.stopLabel")}
      hint={rw("group.stopHint")}
      action={rw("group.stopAction")}
      busy={changes.stop.isPending}
      onSend={(note) => {
        changes.stop.mutate({ path: { id: group.id }, body: { note } });
      }}
      onBack={() => {
        setStopping(false);
      }}
    />
  );
}

function Reading({ group, changes }: PartProps) {
  const { read, toRead, rest } = group.counts;
  return (
    <>
      {group.mayApproveRest ? (
        <ApproveRest group={group} changes={changes} />
      ) : toRead + rest === 0 ? (
        <p>{rw("group.finished")}</p>
      ) : (
        <p role="status">
          {rw("group.progress", { read, total: read + toRead })}{" "}
          {rest === 0 ? null : rw("group.restText", { count: rest })}
        </p>
      )}
      {toRead + rest === 0 ? null : <Stop group={group} changes={changes} />}
    </>
  );
}

function Stopped({ group, changes }: PartProps) {
  const { read, toRead, rest } = group.counts;
  const waiting = toRead + rest;
  return (
    <>
      <Notice title={rw(`group.stopped.${group.stopReason ?? "by_person"}`)}>
        {rw("group.stoppedText", { read, waiting })}
      </Notice>
      {group.maySendBack ? (
        <ReasonForm
          label={rw("group.sendBackLabel")}
          hint={rw("group.sendBackHint")}
          action={rw("group.sendBack", { count: waiting })}
          start={group.note ?? ""}
          busy={changes.sendBack.isPending}
          onSend={(note) => {
            changes.sendBack.mutate({ path: { id: group.id }, body: { note } });
          }}
        />
      ) : null}
      {waiting === 0 ? null : (
        <TextLink asChild standalone>
          <Link to={APP_ROUTES.review}>{rw("group.oneByOne")}</Link>
        </TextLink>
      )}
    </>
  );
}

function Working({ group, changes }: PartProps) {
  const { read, approvedTogether, rest } = group.counts;
  const undoing = group.status === "undoing";
  const { mutate, isPending } = undoing ? changes.undo : changes.approve;
  return (
    <>
      <p role="status">
        {undoing
          ? rw("group.undoing")
          : rw("group.approving", {
              done: read + approvedTogether,
              total: read + approvedTogether + rest,
            })}
      </p>
      <Button
        busy={isPending}
        onClick={() => {
          mutate({ path: { id: group.id }, body: {} });
        }}
      >
        {rw("group.tryAgain")}
      </Button>
      {undoing ? null : <Stop group={group} changes={changes} />}
    </>
  );
}

function Ended({ group }: PartProps) {
  const { read, approvedTogether } = group.counts;
  if (group.status === "sent_back")
    return <Notice title={rw("group.sentBack")}>{rw("group.sentBackText")}</Notice>;
  if (group.status === "undone")
    return <Notice title={rw("group.undone")}>{rw("group.undoneText")}</Notice>;
  return (
    <Notice title={rw("group.approved", { count: read + approvedTogether })}>
      {rw("group.approvedText", { read })}
    </Notice>
  );
}

const PARTS = {
  reading: Reading,
  approving: Working,
  undoing: Working,
  stopped: Stopped,
  approved: Ended,
  sent_back: Ended,
  undone: Ended,
} as const satisfies Record<EmailGroup["status"], (props: PartProps) => unknown>;

export function GroupNext({ group }: { group: EmailGroup }) {
  const changes = useGroupChanges();
  const mayApprove = useHolds(DRAFTS_APPROVE) === true;
  if (!mayApprove) return null;
  const Part = PARTS[group.status];
  const failed = [changes.approve, changes.stop, changes.sendBack, changes.undo].find(
    ({ isError }) => isError,
  );
  return (
    <div className="ce-review__group">
      <ApiProblem area="review" error={failed?.error ?? null} />
      <Part group={group} changes={changes} />
      {group.mayUndo ? (
        <Button
          busy={changes.undo.isPending}
          onClick={() => {
            changes.undo.mutate({ path: { id: group.id } });
          }}
        >
          {rw("group.undo", { count: group.counts.unsent })}
        </Button>
      ) : null}
    </div>
  );
}
