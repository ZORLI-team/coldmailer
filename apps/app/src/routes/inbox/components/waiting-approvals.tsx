/**
 * Drafts waiting for approval in shared mailboxes (CR-145, audit finding R2;
 * AC-F030-1): someone who approves teammates' drafts (`drafts.approve_shared`)
 * sees how many wait, and opens each thread from the list. The API and agents
 * had this queue (`GET /v1/drafts/waiting`, `list_waiting_drafts`); the app
 * did not, so an approver could not see what waited for them. Hidden when
 * nothing waits, or for anyone else.
 */
import { TextLink, WhyDisclosure } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { APP_ROUTES } from "@ce/core/app-routes";
import { DRAFTS_APPROVE_SHARED } from "@ce/core/permissions";
import { useAges } from "../../../lib/ages.ts";
import { NextPageButton } from "../../../components/next-page-button.tsx";
import { useMailboxes } from "../../../lib/mailboxes.ts";
import { useHolds } from "../../../lib/access.ts";
import { useWaitingSharedDrafts, type InboxSearch } from "../queries.ts";
import { intentKey, isIntent } from "./labels.ts";
import { iw } from "./messages.ts";

export function WaitingApprovals({ search }: { search: InboxSearch }) {
  const { age } = useAges();
  const approves = useHolds(DRAFTS_APPROVE_SHARED) === true;
  const waiting = useWaitingSharedDrafts(approves);
  const mailboxes = useMailboxes().data?.items ?? [];
  const { items } = waiting;
  if (!approves || items.length === 0) return null;
  const addressOf = (id: string) =>
    mailboxes.find((mailbox) => mailbox.id === id)?.address ?? iw("inbox.waiting.mailboxGone");
  const summary = waiting.hasNextPage
    ? iw("inbox.waiting.summaryMore", { count: items.length })
    : items.length === 1
      ? iw("inbox.waiting.summaryOne")
      : iw("inbox.waiting.summary", { count: items.length });
  return (
    <div className="ce-inbox__assigned">
      <WhyDisclosure summary={summary}>
        <ul aria-label={iw("inbox.waiting.label")} className="ce-inbox__waiting">
          {items.map((item) => (
            <li key={item.id}>
              <span>
                {iw("inbox.waiting.item", {
                  intent: isIntent(item.intent) ? iw(intentKey(item.intent)) : item.intent,
                  mailbox: addressOf(item.mailboxId),
                  when: age(item.updatedAt),
                })}
              </span>
              <TextLink asChild size="label" standalone>
                <Link to={APP_ROUTES.inbox} search={{ ...search, thread: item.threadId }}>
                  {iw("inbox.waiting.open")}
                </Link>
              </TextLink>
            </li>
          ))}
        </ul>
        <NextPageButton pages={waiting} area="inbox" auto={false}>
          {iw("inbox.waiting.more")}
        </NextPageButton>
      </WhyDisclosure>
    </div>
  );
}
