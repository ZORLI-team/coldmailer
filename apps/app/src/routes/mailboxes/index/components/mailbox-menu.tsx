/**
 * What else a mailbox you may read offers (CR-163): its signature, its
 * sender details (CR-164), its own bounce limits for whoever may change the
 * workspace's (CR-183), a test
 * email to yourself, reading its new mail now instead of at the next
 * check, and removing one you connected (CR-226).
 */
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Icon,
} from "@ce/ui";
import { mxw } from "../../components/messages.ts";
import type { MailboxHealth } from "../queries.ts";

export interface MailboxActions {
  onSignature: (mailbox: MailboxHealth) => void;
  onSender: (mailbox: MailboxHealth) => void;
  /** Undefined for people who may not change the limits. */
  onLimits: ((mailbox: MailboxHealth) => void) | undefined;
  onTest: (mailbox: MailboxHealth) => void;
  /** Tests whether its email reaches the inbox (CR-252). */
  onPlacement: (mailbox: MailboxHealth) => void;
  onSync: (mailbox: MailboxHealth) => void;
  onRemove: (mailbox: MailboxHealth) => void;
}

export function MailboxMenu({
  mailbox,
  busy,
  actions,
}: {
  mailbox: MailboxHealth;
  busy: boolean;
  actions: MailboxActions;
}) {
  const { onLimits } = actions;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="quiet"
          size="sm"
          disabled={busy}
          aria-label={mxw("mailboxes.actionsFor", { address: mailbox.address })}
        >
          <Icon name="moreActions" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem
          onSelect={() => {
            actions.onSignature(mailbox);
          }}
        >
          {mxw("mailboxes.signature.edit")}
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => {
            actions.onSender(mailbox);
          }}
        >
          {mxw("mailboxes.sender.edit")}
        </DropdownMenuItem>
        {onLimits === undefined ? null : (
          <DropdownMenuItem
            onSelect={() => {
              onLimits(mailbox);
            }}
          >
            {mxw("mailboxes.limits.edit")}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem
          onSelect={() => {
            actions.onTest(mailbox);
          }}
        >
          {mxw("mailboxes.test.action")}
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => {
            actions.onPlacement(mailbox);
          }}
        >
          {mxw("mailboxes.placement.action")}
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => {
            actions.onSync(mailbox);
          }}
        >
          {mxw("mailboxes.sync.action")}
        </DropdownMenuItem>
        {mailbox.mine ? (
          <DropdownMenuItem
            onSelect={() => {
              actions.onRemove(mailbox);
            }}
          >
            {mxw("mailboxes.remove.action")}
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
