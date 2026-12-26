/**
 * Settings: Members who left (AC-F013-3, CR-139), for Owners and Admins
 * (`ownership.manage`), shown while someone who left still owns items: one
 * row per person, naming their mailboxes, personas, offers and provider apps,
 * and Give to…, which hands them all to a member picked in a sheet. Mailboxes
 * stay disconnected until the new owner connects them again. The transfer
 * needs a recent sign-in.
 */
import { useSaaSAuth } from "@buildbase/sdk/react";
import {
  Button,
  Field,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Sheet,
  SheetClose,
  SheetContent,
  toast,
} from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { OWNERSHIP_MANAGE } from "@ce/core/permissions";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { useHolds } from "../../../../lib/access.ts";
import { t } from "../../../../messages/index.ts";
import { useTeamMembers } from "../../../../lib/team-members.ts";
import { SettingsRow } from "../../components/settings-row.tsx";
import { leaversOf, useAwaitingTransfers, useGiveItems, type Leaver } from "../queries.ts";
import { trw } from "./messages.ts";

const KINDS = ["mailbox", "persona", "offer", "provider_app"] as const;

/** "Mailboxes: a@x.com, b@x.com. Personas: Founders." for one person's items. */
export function itemsText(leaver: Leaver): string {
  const lines: string[] = [];
  for (const kind of KINDS) {
    const labels = leaver.items
      .filter((item) => item.type === kind)
      .map((item) => item.label ?? trw("transfers.row.gone"));
    if (labels.length > 0) lines.push(trw(`transfers.row.${kind}`, { labels: labels.join(", ") }));
  }
  return lines.join(". ");
}

function GiveSheet({ leaver, onClose }: { leaver: Leaver; onClose: () => void }) {
  const give = useGiveItems();
  const members = useTeamMembers(true);
  const myId = useSaaSAuth().user?.id ?? null;
  const [recipient, setRecipient] = useState("");
  const people = [
    ...(myId === null ? [] : [{ id: myId, name: trw("transfers.sheet.you") }]),
    ...(members.data ?? []).filter((member) => member.id !== leaver.userId),
  ];
  const onSubmit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (recipient === "") return;
    give.mutate(
      { body: { fromUserId: leaver.userId, toUserId: recipient } },
      {
        onSuccess: (answer) => {
          const name = people.find((person) => person.id === recipient)?.name ?? "";
          toast(trw("transfers.done", { count: answer.items.length, name }));
          onClose();
        },
      },
    );
  };
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent
        title={trw("transfers.sheet.title")}
        description={trw("transfers.sheet.text")}
        closeLabel={t("app.close")}
        footer={
          <>
            <SheetClose asChild>
              <Button>{t("app.cancel")}</Button>
            </SheetClose>
            <Button
              type="submit"
              form="give-items-form"
              variant="primary"
              busy={give.isPending}
              disabled={recipient === ""}
            >
              {trw("transfers.sheet.submit")}
            </Button>
          </>
        }
      >
        <form id="give-items-form" className="ce-app-form" onSubmit={onSubmit}>
          <p className="ui-small">{itemsText(leaver)}</p>
          {leaver.items.some((item) => item.type === "mailbox") ? (
            <p className="ui-small">{trw("transfers.sheet.mailboxes")}</p>
          ) : null}
          <Field label={trw("transfers.sheet.recipient")}>
            {(wiring) => (
              <Select value={recipient} onValueChange={setRecipient}>
                <SelectTrigger {...wiring}>
                  <SelectValue placeholder={trw("transfers.sheet.pick")} />
                </SelectTrigger>
                <SelectContent>
                  {people.map((person) => (
                    <SelectItem key={person.id} value={person.id}>
                      {person.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </Field>
          <ApiProblem area="transfers" error={give.error} />
        </form>
      </SheetContent>
    </Sheet>
  );
}

export function TransfersSettings() {
  const holds = useHolds(OWNERSHIP_MANAGE) === true;
  const awaiting = useAwaitingTransfers(holds);
  const [giving, setGiving] = useState<Leaver | null>(null);
  const leavers = leaversOf(awaiting.data?.items ?? []);
  if (!holds || leavers.length === 0) return null;
  return (
    <section className="ce-app-settings" aria-label={trw("transfers.heading")}>
      <h2 className="ui-title">{trw("transfers.heading")}</h2>
      <ul className="ce-app-settings__list">
        {leavers.map((leaver) => (
          <SettingsRow
            key={leaver.userId}
            title={trw("transfers.row.title")}
            text={itemsText(leaver)}
            action={
              <Button
                onClick={() => {
                  setGiving(leaver);
                }}
              >
                {trw("transfers.row.action")}
              </Button>
            }
          />
        ))}
      </ul>
      {giving === null ? null : (
        <GiveSheet
          leaver={giving}
          onClose={() => {
            setGiving(null);
          }}
        />
      )}
    </section>
  );
}
