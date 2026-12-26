/**
 * A sent message's opens and clicks (CR-145, audit finding R7; F-047,
 * AC-F047-2), folded under the message. People only by default; machines
 * and scanners on request. Read only once opened, so a long thread does
 * not ask for every message's activity.
 */
import { Button, WhyDisclosure } from "@ce/ui";
import { useState } from "react";
import { useAges } from "../../lib/ages.ts";
import { ApiProblem } from "../problem/api-problem.tsx";
import { tw } from "./messages.ts";
import { useMessageActivity } from "./queries.ts";

export function MessageActivity({ messageId }: { messageId: string }) {
  const { moment } = useAges();
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  const activity = useMessageActivity(messageId, all, open);
  let body;
  if (!open || activity.isPending) body = null;
  else if (activity.isLoadingError) body = <ApiProblem area="inbox" error={activity.error} />;
  else {
    const { opens, clicks, events } = activity.data;
    body = (
      <>
        <p>{tw("tracking.activity", { opens, clicks })}</p>
        {events.length === 0 ? (
          <p className="ui-small">{tw("tracking.activityNone")}</p>
        ) : (
          <ul className="ce-inbox__claims">
            {events.map((event) => {
              const kind =
                event.kind === "open"
                  ? tw("tracking.kind.open")
                  : event.linkPosition === null
                    ? tw("tracking.kind.clickUnknown")
                    : tw("tracking.kind.click", { position: event.linkPosition });
              const label = event.label === null ? null : tw(`tracking.label.${event.label}`);
              return (
                <li key={event.id}>
                  {[kind, moment(event.occurredAt), label]
                    .filter((part) => part !== null)
                    .join(", ")}
                </li>
              );
            })}
          </ul>
        )}
        <Button
          size="sm"
          onClick={() => {
            setAll(!all);
          }}
        >
          {all ? tw("tracking.activityPeople") : tw("tracking.activityShowAll")}
        </Button>
      </>
    );
  }
  return (
    <WhyDisclosure
      summary={tw("tracking.openedClicked")}
      onToggle={(event) => {
        setOpen(event.currentTarget.open);
      }}
    >
      {body}
    </WhyDisclosure>
  );
}
