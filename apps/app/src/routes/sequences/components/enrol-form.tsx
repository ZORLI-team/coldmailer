/**
 * Enrolling a contact by hand (T-039 step 4; campaigns enrol in bulk later):
 * the address and name, the mailbox to send from (your own or a shared one,
 * connected), the prospect's time zone for the send window (AC-F032-1), and
 * a value for each slot the current version uses. The first step waits for
 * the window; nothing is sent from this form.
 */
import {
  Button,
  Field,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  toast,
} from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { isMergeTag } from "../../../components/merge-tags/tags.ts";
import { TimeZoneField } from "../../../components/time-zone/time-zone-field.tsx";
import { sqw } from "./messages.ts";
import type { Mailbox, Sequence, SequenceChanges } from "../queries.ts";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { slotLabel, slotsOf, type Slot } from "./slots.ts";

export interface EnrolFormProps {
  sequence: Sequence;
  mailboxes: readonly Mailbox[];
  enrol: SequenceChanges["enrol"];
}

const keyOf = (slot: Slot) => `${slot.kind}:${slot.name}`;

export function EnrolForm({ sequence, mailboxes, enrol }: EnrolFormProps) {
  const usable = mailboxes.filter((mailbox) => mailbox.status === "connected");
  // The company's and the mailbox's tags are filled when each email is made (CR-164).
  const slots = slotsOf(...sequence.steps.flatMap((step) => [step.subject, step.body])).filter(
    (slot) => slot.kind === "ai" || !isMergeTag(slot.name),
  );
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [picked, setMailboxId] = useState("");
  // The first usable mailbox until one is picked (the list may arrive after the form).
  const mailboxId = picked !== "" ? picked : (usable[0]?.id ?? "");
  // Empty: the contact's stored time zone. Never the operator's own, which is rarely the prospect's (CR-139).
  const [timeZone, setTimeZone] = useState("");
  const [values, setValues] = useState<Record<string, string>>({});

  const onSubmit = (event: SyntheticEvent) => {
    event.preventDefault();
    const pick = (kind: Slot["kind"]) =>
      Object.fromEntries(
        slots
          .filter((slot) => slot.kind === kind)
          .map((slot) => {
            const value = (values[keyOf(slot)] ?? "").trim();
            return [slot.name, value === "" ? null : value];
          }),
      );
    enrol.mutate(
      {
        path: { id: sequence.id },
        body: {
          email: email.trim(),
          name: name.trim() === "" ? null : name.trim(),
          mailboxId,
          ...(timeZone === "" ? {} : { timeZone }),
          values: { data: pick("data"), ai: pick("ai") },
        },
      },
      {
        onSuccess: () => {
          toast(sqw("sequences.enrol.done", { email: email.trim() }));
          setEmail("");
          setName("");
          setTimeZone("");
          setValues({});
        },
      },
    );
  };

  return (
    <form
      className="ce-app-form ce-sequence__enrol"
      aria-label={sqw("sequences.enrol.heading")}
      onSubmit={onSubmit}
    >
      <h3 className="ce-step__title">{sqw("sequences.enrol.heading")}</h3>
      <p className="ui-small">{sqw("sequences.enrol.text")}</p>
      <div className="ce-sequence__fields">
        <Field label={sqw("sequences.enrol.email")}>
          <Input
            type="email"
            required
            autoComplete="off"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
            }}
          />
        </Field>
        <Field label={sqw("sequences.enrol.name")}>
          <Input
            value={name}
            onChange={(event) => {
              setName(event.target.value);
            }}
          />
        </Field>
        <Field label={sqw("sequences.enrol.mailbox")} hint={sqw("sequences.enrol.mailboxHint")}>
          {(control) => (
            <Select value={mailboxId} onValueChange={setMailboxId}>
              <SelectTrigger {...control}>
                <SelectValue placeholder={sqw("sequences.enrol.noMailbox")} />
              </SelectTrigger>
              <SelectContent>
                {usable.map((mailbox) => (
                  <SelectItem key={mailbox.id} value={mailbox.id}>
                    {mailbox.address}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <TimeZoneField
          label={sqw("sequences.enrol.timeZone")}
          hint={sqw("sequences.enrol.timeZoneHint")}
          value={timeZone}
          onChange={setTimeZone}
          noneLabel={sqw("sequences.enrol.timeZoneStored")}
        />
        {slots.map((slot) => {
          const label = slotLabel(slot);
          return (
            <Field
              key={keyOf(slot)}
              label={
                slot.kind === "ai"
                  ? sqw("sequences.enrol.aiSlot", { name: label })
                  : sqw("sequences.enrol.slot", { name: label })
              }
              hint={slot.optional ? sqw("sequences.enrol.optional") : undefined}
            >
              <Input
                required={!slot.optional}
                value={values[keyOf(slot)] ?? ""}
                onChange={(event) => {
                  setValues({ ...values, [keyOf(slot)]: event.target.value });
                }}
              />
            </Field>
          );
        })}
      </div>
      <div className="ce-app-form__actions">
        <Button
          busy={enrol.isPending}
          type="submit"
          disabled={enrol.isPending || mailboxId === "" || email.trim() === ""}
        >
          {sqw("sequences.enrol.submit")}
        </Button>
      </div>
      <ApiProblem area="sequences" error={enrol.error} />
    </form>
  );
}
