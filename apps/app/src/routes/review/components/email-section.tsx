/**
 * The first email in the pane: to whom it goes and which campaign words it
 * (CR-186), its other subject lines when the campaign tests several, and
 * its text, or the parts to edit.
 */
import { rw } from "./messages.ts";
import type { ReviewItem } from "../queries.ts";
import { isUsed } from "./changed-email.ts";
import { FirstEmail, FollowUps } from "./first-email.tsx";
import { SlotEditor } from "./slot-editor.tsx";

function SentBy({ sentBy }: { sentBy: NonNullable<ReviewItem["sentBy"]> }) {
  return (
    <p className="ce-review__muted ui-small">
      {rw("review.email.sentBy", { campaign: sentBy.name })}
      {sentBy.otherSubjects.length === 0
        ? null
        : ` ${rw("review.email.otherSubjects", {
            subjects: sentBy.otherSubjects.map((subject) => `“${subject}”`).join(", "),
          })}`}
    </p>
  );
}

export interface EmailSectionProps {
  /** With the changes made so far. */
  item: ReviewItem;
  /** As it was read from the server. */
  saved: ReviewItem;
  editing: boolean;
  onChange: (slots: Record<string, string>) => void;
}

export function EmailSection({ item, saved, editing, onChange }: EmailSectionProps) {
  return (
    <section className="ce-review__email" aria-label={rw("review.email.title")}>
      <div className="ce-review__email-head">
        <span className="ui-label">{rw("review.email.title")}</span>
        {item.contact.email === null ? null : (
          <span className="ce-review__muted ui-small">
            {rw("review.email.to", { address: item.contact.email.address })}
          </span>
        )}
      </div>
      <div className="ce-review__email-body">
        {editing ? (
          <SlotEditor
            names={item.aiSlots}
            values={item.slots}
            unused={saved.aiSlots.filter((name) => !isUsed(saved, name))}
            onChange={onChange}
          />
        ) : item.email === null ? (
          <p className="ce-review__muted">{rw("review.email.none")}</p>
        ) : (
          <>
            {item.sentBy === null ? null : <SentBy sentBy={item.sentBy} />}
            <FirstEmail email={item.email} claims={item.claims} />
            <FollowUps followUps={item.followUps} claims={item.claims} />
          </>
        )}
      </div>
    </section>
  );
}
