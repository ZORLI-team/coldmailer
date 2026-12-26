/**
 * Who works a shared mailbox's thread (CR-139, AC-F030-1): the thread's head
 * says who, and a member who sends from shared mailboxes takes a free
 * thread or gives back their own; Owners and Admins pick anyone. The
 * assignee may approve the thread's drafts. Assigned to me narrows the list
 * to the threads you work on. Private mailboxes' threads have no assignee,
 * so neither shows there.
 */
import { useSaaSAuth } from "@buildbase/sdk/react";
import {
  Button,
  FilterPill,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@ce/ui";
import { MAILBOXES_SEND_SHARED, OWNERSHIP_MANAGE } from "@ce/core/permissions";
import { useMailboxes } from "../../../lib/mailboxes.ts";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { useHolds } from "../../../lib/access.ts";
import { useTeamMembers } from "../../../lib/team-members.ts";
import { useAssignThread, type InboxThread, type Mailbox } from "../queries.ts";
import { iw } from "./messages.ts";

const NOBODY = "nobody";

/** Assigned to me, for people who send from shared mailboxes, once a shared mailbox is listed. */
export function AssignedToggle({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  const sends = useHolds(MAILBOXES_SEND_SHARED) === true;
  const shared = useMailboxes().data?.items.some((mailbox) => mailbox.visibility === "shared");
  if (!sends || shared !== true) return null;
  return (
    <div className="ce-inbox__assigned">
      <FilterPill
        pressed={on}
        onClick={() => {
          onChange(!on);
        }}
      >
        {iw("inbox.assigned.toggle")}
      </FilterPill>
    </div>
  );
}

export function AssigneeControl({
  thread,
  mailbox,
}: {
  thread: InboxThread;
  mailbox: Mailbox | undefined;
}) {
  const sends = useHolds(MAILBOXES_SEND_SHARED) === true;
  const assignsOthers = useHolds(OWNERSHIP_MANAGE) === true;
  const me = useSaaSAuth().user?.id ?? null;
  const members = useTeamMembers(assignsOthers || (thread.assignedTo ?? null) !== null);
  const assign = useAssignThread();
  if (mailbox?.visibility !== "shared") return null;
  const current = thread.assignedTo ?? null;
  const nameOf = (id: string) =>
    members.data?.find((member) => member.id === id)?.name ?? iw("inbox.assignee.teammate");
  const who =
    current === null
      ? iw("inbox.assignee.nobody")
      : current === me
        ? iw("inbox.assignee.you")
        : iw("inbox.assignee.someone", { name: nameOf(current) });
  const give = (userId: string | null) => {
    assign.mutate({ path: { id: thread.id }, body: { userId } });
  };
  let action = null;
  if (assignsOthers)
    action = (
      <Select
        value={current ?? NOBODY}
        onValueChange={(value) => {
          give(value === NOBODY ? null : value);
        }}
      >
        <SelectTrigger aria-label={iw("inbox.assignee.pick")}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NOBODY}>{iw("inbox.assignee.pickNobody")}</SelectItem>
          {me === null ? null : <SelectItem value={me}>{iw("inbox.assignee.pickYou")}</SelectItem>}
          {(members.data ?? []).map((member) => (
            <SelectItem key={member.id} value={member.id}>
              {member.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  else if (sends && current === null && me !== null)
    action = (
      <Button
        size="sm"
        busy={assign.isPending}
        onClick={() => {
          give(me);
        }}
      >
        {iw("inbox.assignee.take")}
      </Button>
    );
  else if (sends && current === me)
    action = (
      <Button
        size="sm"
        busy={assign.isPending}
        onClick={() => {
          give(null);
        }}
      >
        {iw("inbox.assignee.giveBack")}
      </Button>
    );
  return (
    <div className="ce-inbox__assignee" role="group" aria-label={iw("inbox.assignee.label")}>
      <span className="ce-inbox__muted">{assignsOthers ? iw("inbox.assignee.label") : who}</span>
      {action}
      <ApiProblem area="inbox" error={assign.error} />
    </div>
  );
}
