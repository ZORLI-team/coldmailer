/**
 * The review queue (design/screens/Review.dc.html, left pane): one row per
 * researched contact, the best-fitting companies first, with who the first
 * email is for (or that no address may be enrolled yet) and the fit score.
 * Each row opens its contact, and the ticked ones are rejected together (CR-237).
 */
import { List, ListRow } from "@ce/ui";
import { useApiClient } from "@ce/client";
import { Link } from "@tanstack/react-router";
import { useRef } from "react";
import { APP_ROUTES } from "@ce/core/app-routes";
import { DRAFTS_APPROVE } from "@ce/core/permissions";
import { BulkBar } from "../../../components/bulk/bulk-bar.tsx";
import { PickRow } from "../../../components/bulk/pick.tsx";
import { NextPageButton } from "../../../components/next-page-button.tsx";
import { useHolds } from "../../../lib/access.ts";
import { useCurrentInView } from "../../../lib/current-in-view.ts";
import { useSelection, type Selection } from "../../../lib/selection.ts";
import { MENU_KEYS, REASON_KEYS, REJECT_REASONS } from "./labels.ts";
import { rw } from "./messages.ts";
import { emailSearch, isOpen, type OpenEmail } from "./open-email.ts";
import { DECIDED, type Queue, type QueueItem } from "../queries.ts";

function who(item: QueueItem): string {
  if (item.email === null)
    return item.contactName === null
      ? rw("review.list.addressNeeded")
      : rw("review.list.whoNeedsAddress", { name: item.contactName });
  if (item.email.status === "invalid") return rw("review.list.noEmail");
  const name = item.contactName ?? item.email.address;
  return item.title === null ? name : rw("review.list.who", { name, title: item.title });
}

const nameOf = (item: QueueItem) =>
  item.contactName === null ? item.companyName : `${item.contactName}, ${item.companyName}`;

/** Rejecting the ticked emails with one reason. Approving stays with reading them (CR-185). */
function QueueBar({ selection }: { selection: Selection<QueueItem> }) {
  const client = useApiClient();
  return (
    <BulkBar
      selection={selection}
      nameOf={nameOf}
      area="review"
      refresh={DECIDED}
      actions={[
        {
          label: rw("review.reject.placeholder"),
          changes: REJECT_REASONS.map((reason) => ({
            label: rw(MENU_KEYS[reason]),
            confirm: (count: number) => ({
              title: rw("review.bulk.rejectTitle", { count, reason: rw(REASON_KEYS[reason]) }),
              text: rw("review.bulk.rejectText"),
              action: rw("review.reject.placeholder"),
            }),
            run: ({ contactId, runId }: QueueItem) =>
              client.call("rejectAngle", { path: { contactId }, body: { runId, reason } }),
            done: (count: number) => rw("review.bulk.rejected", { count }),
          })),
        },
      ]}
    />
  );
}

export function QueueList({ queue, current }: { queue: Queue; current: OpenEmail | undefined }) {
  const { items } = queue;
  const list = useRef<HTMLDivElement>(null);
  const decides = useHolds(DRAFTS_APPROVE) !== false;
  const selection = useSelection(
    items,
    ({ contactId, runId }) => `${contactId}:${runId}`,
    () => decides,
  );
  useCurrentInView(list, current?.contactId);
  return (
    <>
      <List ref={list} aria-label={rw("review.list.label")}>
        {items.map((item) => (
          <PickRow
            key={`${item.contactId}:${item.runId}`}
            selection={selection}
            row={item}
            name={nameOf(item)}
          >
            <ListRow
              asChild
              current={isOpen(item, current)}
              title={item.companyName}
              sub={who(item)}
              score={item.score === null ? undefined : String(item.score)}
            >
              <Link to={APP_ROUTES.review} search={emailSearch(item)} />
            </ListRow>
          </PickRow>
        ))}
      </List>
      <NextPageButton pages={queue} area="review">
        {rw("review.list.more")}
      </NextPageButton>
      <QueueBar selection={selection} />
    </>
  );
}
