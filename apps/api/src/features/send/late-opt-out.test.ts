// CR-166: an opt-out that lands while an email waits for its mailbox, after
// the checks passed, still stops it. Local D1 and the fake SMTP server; no
// real mail host is reached.
import { describe, expect, it } from "vitest";
import type { Vault } from "../../platform/vault/index.ts";
import { suppressAddress } from "../suppression/index.ts";
import {
  coldEmail,
  messageRows,
  provisionedWorkspace,
  sendContext,
  servers,
  smtpMailbox,
  useSend,
} from "./fixtures/send.ts";
import { send } from "./send.ts";

useSend();

describe("an opt-out while a send waits for its mailbox", () => {
  it("CR-166 one that lands after the checks stops the email, and gives the slot back", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await smtpMailbox(workspaceId);
    const message = coldEmail(mailbox);
    const address = message.to[0]?.address ?? "";
    const context = sendContext();
    // Reading the mailbox's password is the last step before the hand over.
    const vault: Vault = {
      ...context.vault,
      forWorkspace(id) {
        const secrets = context.vault.forWorkspace(id);
        return {
          ...secrets,
          async get(name) {
            await suppressAddress(context, {
              workspaceId,
              address,
              reason: "unsubscribed",
              contactId: null,
              unsubscribe: { source: "one_click", messageId: null },
              actor: null,
              correlationId: message.correlationId,
            });
            return secrets.get(name);
          },
        };
      },
    };
    const outcome = await send({ ...context, vault }, message);
    expect(outcome).toMatchObject({ outcome: "blocked", reason: "suppressed" });
    expect(servers.submissions(mailbox.address)).toHaveLength(0);
    const [row] = await messageRows(workspaceId);
    expect(row).toMatchObject({ status: "failed", failureCode: "suppression.suppressed" });
    // The slot is free again: the mailbox's next email goes at once.
    expect(await send(sendContext(), coldEmail(mailbox))).toMatchObject({ outcome: "sent" });
  });
});
