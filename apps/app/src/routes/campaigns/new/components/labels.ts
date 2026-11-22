/** How a mailbox reads in the new campaign wizard (T-093): "Google, shared". */
import type { Schemas } from "@ce/client";
import { t, type MessageKey } from "../../../../messages/index.ts";

const PROVIDER: Readonly<Record<Schemas.Mailbox["provider"], MessageKey>> = {
  google: "mailboxConnect.provider.google",
  microsoft: "mailboxConnect.provider.microsoft",
  smtp: "mailboxConnect.provider.smtp",
};

export function mailboxLine(mailbox: Schemas.Mailbox): string {
  return t("mailboxConnect.row.sub", {
    provider: t(PROVIDER[mailbox.provider]),
    visibility: t(
      mailbox.visibility === "shared" ? "mailboxConnect.row.shared" : "mailboxConnect.row.private",
    ),
  });
}
