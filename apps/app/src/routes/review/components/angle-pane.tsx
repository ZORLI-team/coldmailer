/**
 * One contact's angle (Review design, detail pane): the company and its
 * fit, the actions (reject with a reason, edit the draft, approve and
 * enrol), the first email with its footnotes, the use case and the pain
 * guessed, why now and what speaks against it (CR-189), whether every claim matched a saved source (or, for a flagged
 * angle, what failed), and the contact and evidence beside it. A decided
 * angle says what was decided instead of offering the actions. An email
 * rewritten since research says so, and by whom (CR-163). One whose address
 * may not be enrolled says why, with the fix in place of Approve (CR-240);
 * in a group Approve stays, since the refusal is what takes it out of the group.
 */
import { useAges } from "../../../lib/ages.ts";
import { PaneHeading } from "../../../components/layout/pane-heading.tsx";
import { Button, Icon, Loading, Notice, TextLink } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { APP_ROUTES } from "@ce/core/app-routes";
import { rw } from "./messages.ts";
import { useDecisions, useReviewItem, type EmailGroup, type ReviewItem } from "../queries.ts";
import { AutoMissed } from "./auto-status.tsx";
import { AddressRefused, FixAddress } from "./address-refused.tsx";
import { ApproveDialog } from "./approve-dialog.tsx";
import { withChanges } from "./changed-email.ts";
import { EmailSection } from "./email-section.tsx";
import { useApproveInGroup } from "./groups/approve-in-group.ts";
import { OTHER_AIM_WHY_NOW_KEYS, REASON_KEYS, WHY_NOW_KEYS } from "./labels.ts";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { UnsavedGuard } from "../../../components/unsaved/unsaved-guard.tsx";
import { RejectPicker } from "./reject-picker.tsx";
import { Sources } from "./sources.tsx";
import type { GoOn } from "./use-go-on.ts";
import { unsourced } from "./unsourced.ts";

function fitLine(item: ReviewItem): string {
  const brief = item.company.brief ?? "";
  const score = item.fit?.score ?? null;
  return score === null ? brief : rw("review.fit", { score, brief }).trim();
}

function Decided({ item }: { item: ReviewItem }) {
  const review = item.review;
  if (review === null) return null;
  const text =
    review.decision === "approved"
      ? rw(
          review.automatic
            ? "review.decided.automatic"
            : review.edited
              ? "review.decided.approvedEdited"
              : "review.decided.approved",
        )
      : rw("review.decided.rejected", {
          reason: review.reason === null ? "" : rw(REASON_KEYS[review.reason]),
        });
  return <Notice title={text}>{rw("review.decided.text")}</Notice>;
}

/** An email someone, or an agent for them, rewrote before anyone approved it. */
function Rewritten({ edit }: { edit: NonNullable<ReviewItem["edit"]> }) {
  const { moment } = useAges();
  const title = edit.byAgent ? "review.rewritten.agent" : "review.rewritten.person";
  return (
    <Notice title={rw(title, { when: moment(edit.at) })}>{rw("review.rewritten.text")}</Notice>
  );
}

/** What the first try failed, when the email was written again (CR-173). */
function FirstTry({ item }: { item: ReviewItem }) {
  const [first] = item.attemptChecks;
  if (item.attemptChecks.length < 2 || first === undefined || first.length === 0) return null;
  return (
    <details className="ce-review__muted ui-small">
      <summary>{rw("review.firstTry.title")}</summary>
      {first.map((each) => each.detail).join(" ")}
    </details>
  );
}

function Checks({ item }: { item: ReviewItem }) {
  if (item.edit !== null) return <Rewritten edit={item.edit} />;
  if (item.status === "ready") {
    const open = unsourced(item);
    if (open.length > 0)
      return (
        <Notice
          tone="caution"
          title={rw(open.length === 1 ? "review.unsourced.one" : "review.unsourced.many")}
        >
          {open.map((sentence) => `“${sentence}”`).join(" ")} {rw("review.unsourced.text")}
        </Notice>
      );
    return (
      <p className="ce-review__check">
        <Icon name="verified" />
        {rw("review.checked", { company: item.company.name })}
      </p>
    );
  }
  return (
    <Notice tone="caution" title={rw("review.flagged.title")}>
      {item.failedChecks.length === 0
        ? rw("review.flagged.noText")
        : item.failedChecks.map((each) => each.detail).join(" ")}
    </Notice>
  );
}

function Body({
  item,
  group,
  goOn,
}: {
  item: ReviewItem;
  group: EmailGroup | undefined;
  goOn: GoOn;
}) {
  const decisions = useDecisions();
  const inGroup = useApproveInGroup(group, decisions.approve, goOn);
  const [editing, setEditing] = useState(item.status === "flagged" && item.email === null);
  const [slots, setSlots] = useState<Record<string, string>>(item.slots);
  const [approving, setApproving] = useState(false);
  const edited = item.aiSlots.some((name) => (slots[name] ?? "") !== (item.slots[name] ?? ""));
  const changes = edited
    ? Object.fromEntries(item.aiSlots.map((name) => [name, slots[name] ?? ""]))
    : null;
  const shown = withChanges(item, slots);
  const open = item.review === null;
  const deciding = [decisions.approve, decisions.reject].some(
    (each) => each.isPending || each.isSuccess,
  );
  return (
    <>
      <UnsavedGuard dirty={open && edited && !deciding} />
      <div className="ce-review__head ce-app-pane__head">
        <div className="ce-review__title">
          <PaneHeading>{item.company.name}</PaneHeading>
          <p className="ce-review__muted">{fitLine(item)}</p>
        </div>
        {open ? (
          <div className="ce-review__actions">
            <RejectPicker
              item={item}
              reject={decisions.reject}
              undo={decisions.undoReject}
              onRejected={goOn.next}
            />
            <Button
              aria-pressed={editing}
              onClick={() => {
                setEditing(!editing);
              }}
            >
              {editing ? rw("review.edit.done") : rw("review.edit.action")}
            </Button>
            {inGroup === null && item.contact.refusal !== null ? (
              <FixAddress companyId={item.companyId} />
            ) : (
              <Button
                variant="primary"
                busy={inGroup !== null && decisions.approve.isPending}
                onClick={() => {
                  if (inGroup === null) setApproving(true);
                  else inGroup(item, changes);
                }}
              >
                {rw(inGroup === null ? "review.approve.action" : "group.approveOne")}
              </Button>
            )}
          </div>
        ) : null}
      </div>
      <Decided item={item} />
      <AddressRefused item={item} />
      {!open || item.skipped === null ? null : (
        <Notice tone="caution" title={rw("review.skipped.title")}>
          {rw("review.skipped.text", { why: item.skipped })}
        </Notice>
      )}
      {open ? <AutoMissed item={item} /> : null}
      {open && edited && !editing ? <Notice>{rw("review.edit.pending")}</Notice> : null}
      <ApiProblem area="review" error={decisions.reject.error} />
      {inGroup === null ? null : <ApiProblem area="review" error={decisions.approve.error} />}
      <div className="ce-review__columns">
        <div className="ce-review__main">
          <EmailSection item={shown} saved={item} editing={editing} onChange={setSlots} />
          <div className="ce-review__angle">
            <div>
              <h3 className="ui-label">{rw("review.useCase")}</h3>
              <p>{item.useCase ?? rw("review.none")}</p>
            </div>
            <div>
              <h3 className="ui-label">{rw(item.sells ? "review.pain" : "review.pain.other")}</h3>
              <p>{item.pain ?? rw("review.none")}</p>
            </div>
            {item.whyNow === null ? null : (
              <div>
                <h3 className="ui-label">{rw("review.whyNow")}</h3>
                <p>{rw((item.sells ? WHY_NOW_KEYS : OTHER_AIM_WHY_NOW_KEYS)[item.whyNow])}</p>
              </div>
            )}
            {item.doubt === null ? null : (
              <div>
                <h3 className="ui-label">{rw("review.doubt")}</h3>
                <p>{item.doubt}</p>
              </div>
            )}
          </div>
          <Checks item={shown} />
          <FirstTry item={item} />
        </div>
        <Sources item={item} />
      </div>
      {approving ? (
        <ApproveDialog
          open
          onOpenChange={setApproving}
          item={shown}
          slots={changes}
          approve={decisions.approve}
          goOn={goOn}
        />
      ) : null}
    </>
  );
}

export interface AnglePaneProps {
  contactId: string;
  /** Which of their emails (CR-222); the newest that waits without it. */
  runId?: string | undefined;
  /** The group whose sample is being read (CR-185): one click approves, and the next email opens. */
  group?: EmailGroup | undefined;
  /** Where to go after a decision. */
  goOn: GoOn;
}

export function AnglePane({ contactId, runId, group, goOn }: AnglePaneProps) {
  const item = useReviewItem(contactId, { runId, campaignId: group?.campaignId });
  return (
    <section className="ce-review__detail" aria-label={rw("review.detail.label")}>
      <TextLink asChild standalone size="small" className="ce-review__back">
        <Link to={APP_ROUTES.review} search={group === undefined ? {} : { group: group.id }}>
          {rw("review.back")}
        </Link>
      </TextLink>
      {item.isPending ? (
        <Loading shape="page" label={rw("review.loadingOne")} />
      ) : item.isLoadingError ? (
        <ApiProblem area="review" error={item.error} />
      ) : (
        <Body
          key={[item.data.contactId, item.data.runId, item.data.edit?.at].join(":")}
          item={item.data}
          group={group}
          goOn={goOn}
        />
      )}
    </section>
  );
}
