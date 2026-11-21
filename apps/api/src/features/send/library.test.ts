// T-030: stored templates and signatures, as the send interface uses them
// (F-024). Local D1 and the fake SMTP and IMAP servers.
import { AppError } from "@ce/core/errors";
import { newId } from "@ce/core/ids";
import PostalMime from "postal-mime";
import { describe, expect, it } from "vitest";
import { createTemplate, setSignature, signatureFor, updateTemplate } from "./library.ts";
import {
  coldEmail,
  db,
  messageRow,
  provisionedWorkspace,
  sendContext,
  servers,
  smtpMailbox,
  useSend,
} from "./fixtures/send.ts";
import { send } from "./send.ts";

useSend();

const TEMPLATE = {
  name: "First touch",
  purpose: "first_email" as const,
  subject: "{{company}} and late invoices",
  body: "Hi {{first_name}},\n\n{{ai:opener}}\n\nOpen to a short call?",
};

describe("stored templates", () => {
  it("AC-F024-2 a stored template renders with the message's values, and the row names it", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await smtpMailbox(workspaceId);
    const template = await createTemplate(db(), workspaceId, TEMPLATE, {
      id: newId("tpl"),
      actor: "usr_owner",
    });
    const outcome = await send(
      sendContext(),
      coldEmail(mailbox, {
        template: { kind: "stored", templateId: template.id },
      }),
    );
    if (outcome.outcome !== "sent") throw new Error(JSON.stringify(outcome));
    expect(await messageRow(workspaceId, outcome.messageId)).toMatchObject({
      templateId: template.id,
      subject: "Northwind and late invoices",
    });
    const parsed = await PostalMime.parse(servers.submissions(mailbox.address)[0]?.raw ?? "");
    expect(parsed.text).toBe(
      "Hi Priya,\n\nSaw Northwind moved its supplier payments to weekly runs.\n\nOpen to a short call?",
    );
  });

  it("T-030 a template is saved only with readable slots, and only in its own workspace", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const other = await provisionedWorkspace();
    const broken = createTemplate(
      db(),
      workspaceId,
      { ...TEMPLATE, body: "Hi {{first name}}" },
      { id: newId("tpl"), actor: "usr_owner" },
    );
    await expect(broken).rejects.toMatchObject({ code: "validation.invalid_input" });
    const template = await createTemplate(db(), workspaceId, TEMPLATE, {
      id: newId("tpl"),
      actor: "usr_owner",
    });
    const changed = await updateTemplate(
      db(),
      workspaceId,
      template.id as `tpl_${string}`,
      { ...TEMPLATE, name: "Second" },
      "usr_admin",
    );
    expect(changed).toMatchObject({ name: "Second", updatedBy: "usr_admin" });
    await expect(
      updateTemplate(
        db(),
        other.workspaceId,
        template.id as `tpl_${string}`,
        TEMPLATE,
        "usr_admin",
      ),
    ).rejects.toMatchObject({ code: "resource.not_found" });
    const mailbox = await smtpMailbox(other.workspaceId);
    const refused = await send(
      sendContext(),
      coldEmail(mailbox, {
        template: { kind: "stored", templateId: template.id },
      }),
    ).catch((error: unknown) => error);
    expect(refused).toBeInstanceOf(AppError);
    expect((refused as AppError).code).toBe("send.template_not_found");
    expect(servers.submissions(mailbox.address)).toEqual([]);
  });
});

describe("signatures", () => {
  it("T-030 the member's signature on that mailbox wins, then the mailbox's, then the member's own", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await smtpMailbox(workspaceId);
    const id = mailbox.mailboxId;
    expect(await signatureFor(db(), workspaceId, id, "usr_sam")).toBeNull();
    await setSignature(
      db(),
      workspaceId,
      { mailboxId: null, userId: "usr_sam" },
      "Sam",
      newId("sig"),
    );
    expect(await signatureFor(db(), workspaceId, id, "usr_sam")).toBe("Sam");
    expect(await signatureFor(db(), workspaceId, id, null)).toBeNull();
    await setSignature(
      db(),
      workspaceId,
      { mailboxId: id, userId: null },
      "Brightside team",
      newId("sig"),
    );
    expect(await signatureFor(db(), workspaceId, id, "usr_sam")).toBe("Brightside team");
    expect(await signatureFor(db(), workspaceId, id, null)).toBe("Brightside team");
    await setSignature(
      db(),
      workspaceId,
      { mailboxId: id, userId: "usr_sam" },
      "Sam Rivera\nBrightside",
      newId("sig"),
    );
    await setSignature(
      db(),
      workspaceId,
      { mailboxId: id, userId: "usr_sam" },
      "Sam R.\nBrightside",
      newId("sig"),
    );
    expect(await signatureFor(db(), workspaceId, id, "usr_sam")).toBe("Sam R.\nBrightside");
    await expect(
      setSignature(db(), workspaceId, { mailboxId: null, userId: null }, "Nobody", newId("sig")),
    ).rejects.toMatchObject({ code: "validation.invalid_input" });
  });

  it("T-030 the signature goes below the body after the -- line, and can be left off", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await smtpMailbox(workspaceId);
    await setSignature(
      db(),
      workspaceId,
      { mailboxId: mailbox.mailboxId, userId: null },
      "Sam Rivera\nBrightside",
      newId("sig"),
    );
    await send(sendContext(), coldEmail(mailbox, { senderUserId: "usr_sam" }));
    const parsed = await PostalMime.parse(servers.submissions(mailbox.address)[0]?.raw ?? "");
    expect(parsed.text).toBe(
      "Hi Priya,\n\nSaw Northwind moved its supplier payments to weekly runs.\n\nWorth a short call next week?\n\n-- \nSam Rivera\nBrightside\n",
    );
  });
});
