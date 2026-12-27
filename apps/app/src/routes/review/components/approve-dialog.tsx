/**
 * "Approve and enrol" (AC-F041-1): the campaign the contact is enrolled in
 * (one targeting the angle's persona; it sends from its pool, T-053), with
 * a warning when another campaign already holds the company (AC-F042-2),
 * and the contact's time zone for the send window when it is not known. The
 * first step waits for the window; nothing is sent from here.
 * Then the next email opens, or the person closes this one (CR-237).
 */
import {
  Button,
  CheckboxField,
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  Loading,
  Notice,
  RadioGroup,
  RadioGroupItem,
  toast,
} from "@ce/ui";
import { useId, useState, type SyntheticEvent } from "react";
import { t } from "../../../messages/index.ts";
import { SendEstimate } from "../../../components/waiting/send-estimate.tsx";
import { TimeZoneField } from "../../../components/time-zone/time-zone-field.tsx";
import { ownTimeZone } from "../../../lib/time-zones.ts";
import { textOf, withChanges } from "./changed-email.ts";
import { FirstEmail, FollowUps } from "./first-email.tsx";
import { rw } from "./messages.ts";
import type { GoOn } from "./use-go-on.ts";
import { useEnrolChoices, useReviewItem, type Decisions, type ReviewItem } from "../queries.ts";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";

export interface ApproveDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** As it reads in the pane, with the changes made there. */
  item: ReviewItem;
  /** The edited slot texts, or null when the angle is approved as written. */
  slots: Record<string, string> | null;
  approve: Decisions["approve"];
  goOn: GoOn;
}

/** One of a few choices as radios (a select's list would open under the dialog's overlay). */
function Choice({
  label,
  value,
  onChange,
  options,
  empty,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly { id: string; name: string }[];
  empty: string;
}) {
  const id = useId();
  return (
    <div className="ce-field">
      <span id={id}>{label}</span>
      {options.length === 0 ? (
        <span className="ce-review__muted">{empty}</span>
      ) : (
        <RadioGroup aria-labelledby={id} value={value} onValueChange={onChange}>
          {options.map((option) => (
            <RadioGroupItem key={option.id} value={option.id} label={option.name} />
          ))}
        </RadioGroup>
      )}
    </div>
  );
}

/** The first email in the words of a campaign other than the one it was read for (CR-186). */
function OtherWording({ item, campaignId }: { item: ReviewItem; campaignId: string }) {
  const other = useReviewItem(item.contactId, { runId: item.runId, campaignId });
  if (other.isPending) return <Loading label={rw("review.loadingOne")} />;
  if (other.isLoadingError) return <ApiProblem area="review" error={other.error} />;
  const { email, followUps, sentBy } = withChanges(other.data, item.slots);
  if (email === null) return null;
  if (item.email !== null && textOf(email, followUps) === textOf(item.email, item.followUps))
    return null;
  return (
    <section aria-label={rw("review.approve.otherWording", { campaign: sentBy?.name ?? "" })}>
      <p className="ui-small">
        {rw("review.approve.otherWording", { campaign: sentBy?.name ?? "" })}
      </p>
      <FirstEmail email={email} claims={[]} />
      <FollowUps followUps={followUps} claims={[]} />
    </section>
  );
}

export function ApproveDialog({
  open,
  onOpenChange,
  item,
  slots,
  approve,
  goOn,
}: ApproveDialogProps) {
  const choices = useEnrolChoices(open, item.companyId);
  const campaigns = (choices.campaigns.data?.items ?? [])
    // An archived campaign enrols no one (T-080), so it is not offered.
    .filter((each) => each.persona.id === item.personaId && each.status !== "archived")
    .sort((a, b) => Number(b.status === "active") - Number(a.status === "active"))
    .map((each) => ({ id: each.id, name: each.name, status: each.status }));
  const holder = choices.directory.data?.companies[0]?.campaign ?? null;
  const [campaignId, setCampaignId] = useState("");
  const known = item.contact.timeZone;
  // Theirs when it is known; else the reader's own, which is right more often than none (CR-186).
  const [timeZone, setTimeZone] = useState(known ?? ownTimeZone());
  // One's own is a guess, so it is kept on the person only when someone says it is theirs (CR-245).
  const [theirs, setTheirs] = useState(false);
  // The one that holds the company, when it is among those offered (CR-225).
  const held = campaigns.find((each) => each.id === holder?.id);
  const campaign = campaignId !== "" ? campaignId : (held?.id ?? campaigns[0]?.id ?? "");
  // Until its campaign is launched, nothing goes and no time would be true (CR-203).
  const running = campaigns.some((each) => each.id === campaign && each.status === "active");
  const name = item.contact.name ?? item.company.name;

  const approveAnd = (then: () => void) => {
    // The promise: the pane may show the next prospect before a callback would run (CR-225).
    approve
      .mutateAsync({
        path: { contactId: item.contactId },
        body: {
          runId: item.runId,
          // Approves the email as it was shown: refused if someone rewrote it since (CR-163).
          writtenAt: item.writtenAt,
          ...(item.edit === null ? {} : { editedAt: item.edit.at }),
          campaignId: campaign,
          timeZone,
          ...(known === null && theirs ? { keepTimeZone: true } : {}),
          ...(slots === null ? {} : { slots }),
        },
      })
      .then(
        () => {
          toast(rw("review.approve.done", { name }));
          onOpenChange(false);
          then();
        },
        // Shown in the dialog, from the change's own error.
        () => undefined,
      );
  };

  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    approveAnd(goOn.next);
  };
  const ready = campaign !== "" && !choices.directory.isPending;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={submit} aria-label={rw("review.approve.title", { name })}>
          <DialogBody>
            <DialogTitle>{rw("review.approve.title", { name })}</DialogTitle>
            <DialogDescription>{rw("review.approve.text")}</DialogDescription>
            {choices.campaigns.isPending || choices.directory.isPending ? (
              <Loading label={rw("review.approve.campaignsLoading")} />
            ) : choices.campaigns.isLoadingError ? (
              <ApiProblem area="review" error={choices.campaigns.error} />
            ) : (
              <Choice
                label={rw("review.approve.campaign")}
                value={campaign}
                onChange={setCampaignId}
                options={campaigns}
                empty={rw("review.approve.noCampaign")}
              />
            )}
            {holder !== null && holder.id !== campaign ? (
              <Notice tone="caution" title={rw("review.approve.heldTitle")}>
                {rw("review.approve.heldText", {
                  company: item.company.name,
                  campaign: holder.name,
                })}
              </Notice>
            ) : null}
            <TimeZoneField
              label={rw("review.approve.timeZone")}
              hint={rw(
                known === null ? "review.approve.timeZoneOwn" : "review.approve.timeZoneHint",
              )}
              value={timeZone}
              onChange={(picked) => {
                setTimeZone(picked);
                setTheirs(true);
              }}
            />
            {known === null ? (
              <CheckboxField
                label={rw("review.approve.timeZoneKeep", { name })}
                checked={theirs}
                onCheckedChange={(checked) => {
                  setTheirs(checked === true);
                }}
              />
            ) : null}
            {/* Below every choice: it loads after one is made, and must not move the others away. */}
            {campaign === "" || campaign === item.sentBy?.campaignId ? null : (
              <OtherWording item={item} campaignId={campaign} />
            )}
            {running ? <SendEstimate campaignId={campaign} count={1} timeZone={timeZone} /> : null}
            <ApiProblem area="review" error={approve.error} />
          </DialogBody>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" disabled={approve.isPending}>
                {t("app.cancel")}
              </Button>
            </DialogClose>
            {goOn.hasNext ? (
              <Button
                type="button"
                disabled={!ready || approve.isPending}
                onClick={() => {
                  approveAnd(goOn.close);
                }}
              >
                {rw("review.approve.close")}
              </Button>
            ) : null}
            <Button busy={approve.isPending} type="submit" variant="primary" disabled={!ready}>
              {rw(goOn.hasNext ? "review.approve.next" : "review.approve.action")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
