/** How a mailbox reads in the new campaign wizard (T-093): "Google, shared". */
import type { Schemas } from "@ce/client";
import { mt, type ConnectWord } from "../../../mailboxes/connect/components/messages.ts";

const PROVIDER: Readonly<Record<Schemas.Mailbox["provider"], ConnectWord>> = {
  google: "mailboxConnect.provider.google",
  microsoft: "mailboxConnect.provider.microsoft",
  smtp: "mailboxConnect.provider.smtp",
};

export function mailboxLine(mailbox: Schemas.Mailbox): string {
  return mt("mailboxConnect.row.sub", {
    provider: mt(PROVIDER[mailbox.provider]),
    visibility: mt(
      mailbox.visibility === "shared" ? "mailboxConnect.row.shared" : "mailboxConnect.row.private",
    ),
  });
}
