/**
 * One mailbox's own bounce limits (CR-183): the bounce rate and the fewest
 * bounces that pause it. A field left empty follows the workspace's sending
 * rules, whose value it shows.
 */
import { BOUNCE_PAUSE_MIN_HIGHEST, BOUNCE_PAUSE_WINDOW_DAYS } from "@ce/core/constants";
import {
  Button,
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  Field,
  Input,
  Loading,
  toast,
} from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { t } from "../../../../messages/index.ts";
import { rulesOf, useSendingRules, type SendingRules } from "../../../settings/sending/queries.ts";
import { mxw } from "../../components/messages.ts";
import { useLimitsSave, type MailboxHealth } from "../queries.ts";
import { percent } from "./labels.ts";

const PERCENT = 100;

interface BounceLimitsDialogProps {
  mailbox: MailboxHealth;
  onClose: () => void;
}

const shownRate = (rate: number | null) =>
  rate === null ? "" : String(Math.round(rate * PERCENT * PERCENT) / PERCENT);
const numberOf = (text: string) => (text.trim() === "" ? null : Number(text));

function LimitsForm({
  mailbox,
  workspace,
  onClose,
}: BounceLimitsDialogProps & { workspace: SendingRules | null }) {
  const save = useLimitsSave();
  const { ownLimits, paused } = mailbox.sending;
  const [rate, setRate] = useState(shownRate(ownLimits.pauseRate));
  const [least, setLeast] = useState(ownLimits.pauseMin === null ? "" : String(ownLimits.pauseMin));
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    const share = numberOf(rate);
    save.mutate(
      {
        path: { id: mailbox.id },
        body: { pauseRate: share === null ? null : share / PERCENT, pauseMin: numberOf(least) },
      },
      {
        onSuccess: () => {
          toast(mxw("mailboxes.limits.saved"));
          onClose();
        },
      },
    );
  };
  const hint = (value: string | undefined) =>
    value === undefined ? undefined : mxw("mailboxes.limits.workspace", { value });
  return (
    <form onSubmit={submit}>
      <DialogBody>
        <DialogTitle>{mxw("mailboxes.limits.title", { address: mailbox.address })}</DialogTitle>
        <DialogDescription>
          {mxw("mailboxes.limits.text", { days: BOUNCE_PAUSE_WINDOW_DAYS })}
        </DialogDescription>
        {paused ? <p className="ui-small">{mxw("mailboxes.limits.pausedNote")}</p> : null}
        <div className="ce-app-form">
          <Field
            label={mxw("mailboxes.limits.rate")}
            hint={hint(workspace === null ? undefined : percent(workspace.bouncePauseRate))}
          >
            <Input
              type="number"
              inputMode="decimal"
              min={0}
              max={PERCENT}
              step="any"
              value={rate}
              onChange={(event) => {
                setRate(event.target.value);
              }}
            />
          </Field>
          <Field
            label={mxw("mailboxes.limits.min")}
            hint={hint(workspace === null ? undefined : String(workspace.bouncePauseMin))}
          >
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              max={BOUNCE_PAUSE_MIN_HIGHEST}
              step={1}
              value={least}
              onChange={(event) => {
                setLeast(event.target.value);
              }}
            />
          </Field>
          <ApiProblem area="sending" error={save.error} />
        </div>
      </DialogBody>
      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" disabled={save.isPending}>
            {t("app.cancel")}
          </Button>
        </DialogClose>
        <Button type="submit" variant="primary" busy={save.isPending} disabled={save.isPending}>
          {mxw("mailboxes.limits.save")}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function BounceLimitsDialog({ mailbox, onClose }: BounceLimitsDialogProps) {
  const rules = useSendingRules();
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent>
        {rules.isPending ? (
          <DialogBody>
            <DialogTitle>{mxw("mailboxes.limits.title", { address: mailbox.address })}</DialogTitle>
            <Loading shape="row" label={mxw("mailboxes.limits.loading")} />
          </DialogBody>
        ) : (
          <LimitsForm
            mailbox={mailbox}
            workspace={rules.data === undefined ? null : rulesOf(rules.data.setting.value)}
            onClose={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
