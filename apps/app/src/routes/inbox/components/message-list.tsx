/**
 * The thread's messages, oldest first: earlier ones folded to who, when and
 * their first line; the newest open, set as a letter. Message text is the
 * newest part of each message (quotes and signatures cut by the API). Each
 * message we sent folds its opens and clicks under it (CR-145).
 */
import { useAges } from "../../../lib/ages.ts";
import { iw } from "./messages.ts";
import type { InboxMessage } from "../queries.ts";
import { LetterText } from "./letter-text.tsx";
import { MessageActivity } from "../../../components/tracking/message-activity.tsx";

function senderOf(message: InboxMessage): string {
  return message.direction === "outbound" ? iw("inbox.message.you") : message.from;
}

function Meta({ message }: { message: InboxMessage }) {
  const { moment } = useAges();
  return (
    <>
      <span className="ce-inbox__sender">{senderOf(message)}</span>
      <span className="ui-small ce-inbox__muted">
        {message.sentAt === null ? iw("inbox.message.noDate") : moment(message.sentAt)}
      </span>
    </>
  );
}

function Body({ message }: { message: InboxMessage }) {
  return (
    <>
      {message.text === null ? (
        <p className="ui-small ce-inbox__muted">{iw("inbox.message.noText")}</p>
      ) : (
        <LetterText text={message.text} />
      )}
      {message.direction === "outbound" ? <MessageActivity messageId={message.id} /> : null}
    </>
  );
}

export function MessageList({ messages }: { messages: readonly InboxMessage[] }) {
  const newest = messages.at(-1);
  if (newest === undefined) return null;
  return (
    <div className="ce-inbox__messages">
      {messages.slice(0, -1).map((message) => (
        <details key={message.id} className="ce-inbox__folded">
          <summary>
            <Meta message={message} />
            <span className="ce-inbox__snippet">{message.text?.replace(/\s+/g, " ") ?? ""}</span>
          </summary>
          <Body message={message} />
        </details>
      ))}
      <article
        className="ce-inbox__message"
        aria-label={iw("inbox.message.label", { sender: senderOf(newest) })}
      >
        <div className="ce-inbox__message-head">
          <Meta message={newest} />
        </div>
        <Body message={newest} />
      </article>
    </div>
  );
}
