/** How a mailbox's connection stands, in the words of the Mailboxes screen and with its tone. */
import { mxw } from "../../components/messages.ts";
import type { Mailbox } from "../queries.ts";
import { mt } from "./messages.ts";

export const MAILBOX_STATUS: Readonly<
  Record<Mailbox["status"], { label: string; tone: "positive" | "caution" | "waiting" | "neutral" }>
> = {
  connected: { label: mt("mailboxConnect.status.connected"), tone: "positive" },
  degraded: { label: mxw("mailboxes.status.degraded"), tone: "caution" },
  reconnect_needed: { label: mxw("mailboxes.status.reconnect"), tone: "caution" },
  awaiting_transfer: { label: mxw("mailboxes.status.transfer"), tone: "waiting" },
  stopped: { label: mxw("mailboxes.status.stopped"), tone: "neutral" },
};
