/**
 * The review queue (design/screens/Review.dc.html, left pane): one row per
 * researched contact, the best-fitting companies first, with who the first
 * email is for (or that no address may be enrolled yet) and the fit score.
 * Each row opens its contact; "Show more" reads the next page.
 */
import { Button, List, ListRow } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { APP_ROUTES } from "@ce/core/app-routes";
import { rw } from "./messages.ts";
import { emailSearch, isOpen, type OpenEmail } from "./open-email.ts";
import { useQueuePage, type QueueItem } from "../queries.ts";

function who(item: QueueItem): string {
  if (item.email === null)
    return item.contactName === null
      ? rw("review.list.addressNeeded")
      : rw("review.list.whoNeedsAddress", { name: item.contactName });
  if (item.email.status === "invalid") return rw("review.list.noEmail");
  const name = item.contactName ?? item.email.address;
  return item.title === null ? name : rw("review.list.who", { name, title: item.title });
}

function Rows({ items, current }: { items: readonly QueueItem[]; current: OpenEmail | undefined }) {
  return (
    <>
      {items.map((item) => (
        <ListRow
          key={`${item.contactId}:${item.runId}`}
          asChild
          current={isOpen(item, current)}
          title={item.companyName}
          sub={who(item)}
          score={item.score === null ? undefined : String(item.score)}
        >
          <Link to={APP_ROUTES.review} search={emailSearch(item)} />
        </ListRow>
      ))}
    </>
  );
}

function NextPage({ cursor, current }: { cursor: string; current: OpenEmail | undefined }) {
  const [shown, setShown] = useState(false);
  const page = useQueuePage(cursor, shown);
  // The button stays while the next page loads, busy, and comes back if it failed (CR-138).
  if (page.data === undefined)
    return (
      <Button
        className="ce-review__more"
        busy={shown && page.isPending && !page.isError}
        onClick={() => {
          if (shown) void page.refetch();
          else setShown(true);
        }}
      >
        {rw("review.list.more")}
      </Button>
    );
  return (
    <>
      <Rows items={page.data.items} current={current} />
      {page.data.nextCursor === null ? null : (
        <NextPage cursor={page.data.nextCursor} current={current} />
      )}
    </>
  );
}

export function QueueList({
  items,
  nextCursor,
  current,
}: {
  items: readonly QueueItem[];
  nextCursor: string | null;
  current: OpenEmail | undefined;
}) {
  return (
    <List aria-label={rw("review.list.label")}>
      <Rows items={items} current={current} />
      {nextCursor === null ? null : <NextPage cursor={nextCursor} current={current} />}
    </List>
  );
}
