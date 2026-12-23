/**
 * `@ce/testing/fixtures/mime`: raw messages in the shapes real mail takes,
 * for the inbound sync's tests (F-025): replies from Gmail, Outlook and
 * Apple Mail (with colleagues in Cc), a reply that lost its threading
 * headers, forwards and replies to forwards, auto-replies, new messages,
 * newsletters, delivery status reports from Postfix, Gmail and Exchange, and
 * complaint reports.
 * Each builder takes the people, subject and Message-IDs to use and answers
 * the raw text with its own Message-ID. Fake addresses only.
 */
export {
  delayedBounce,
  exchangeBounce,
  gmailBounce,
  postfixBounce,
  type BounceInput,
} from "./bounces.ts";
export { complaintReport, type ComplaintInput } from "./complaints.ts";
export {
  forward,
  forwardReply,
  newMessage,
  newsletter,
  type ForwardInput,
  type ForwardReplyInput,
  type NewMessageInput,
} from "./forwards.ts";
export { rfc5322Date, type MimeParty } from "./headers.ts";
export {
  autoReply,
  gmailReply,
  headerlessReply,
  outlookReply,
  replyAll,
  type MimeFixture,
  type ReplyInput,
} from "./replies.ts";
