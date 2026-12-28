/**
 * "Test inbox placement" (CR-252): one email from the mailbox to the other
 * mailboxes connected here, and where each copy landed. The server picks the
 * mailboxes, so there is no address to type. Results come in while the
 * dialog is open, and are there when it is opened again.
 */
import {
  Button,
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  Loading,
  StatusChip,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableStack,
  toast,
} from "@ce/ui";
import type { ComponentProps, SyntheticEvent } from "react";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { useAges } from "../../../../lib/ages.ts";
import { t } from "../../../../messages/index.ts";
import { mxw } from "../../components/messages.ts";
import {
  usePlacementStart,
  usePlacementTests,
  type MailboxHealth,
  type PlacementTest,
} from "../queries.ts";
import { TestChoiceFields, useTestChoice } from "./test-choice.tsx";

type Copy = PlacementTest["copies"][number];

const TONE: Readonly<Record<Copy["result"], ComponentProps<typeof StatusChip>["tone"]>> = {
  waiting: "waiting",
  inbox: "positive",
  tab: "waiting",
  spam: "caution",
  elsewhere: "waiting",
  missing: "caution",
  unread: "waiting",
};

function Result({ test }: { test: PlacementTest }) {
  const { moment } = useAges();
  return (
    <Table>
      <TableCaption>
        {mxw("mailboxes.placement.caption", { subject: test.subject, when: moment(test.sentAt) })}
      </TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>{mxw("mailboxes.placement.column.to")}</TableHead>
          <TableHead>{mxw("mailboxes.placement.column.result")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {test.copies.map((copy) => (
          <TableRow key={copy.mailboxId}>
            <TableCell>
              <TableStack
                primary={copy.address}
                secondary={copy.sameDomain ? mxw("mailboxes.placement.sameDomain") : undefined}
              />
            </TableCell>
            <TableCell>
              <StatusChip tone={TONE[copy.result]}>
                {mxw(`mailboxes.placement.result.${copy.result}`)}
              </StatusChip>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/** What to do next, for the newest test only. */
function Advice({ test }: { test: PlacementTest }) {
  const results = test.copies.map((copy) => copy.result);
  if (results.includes("spam")) return <p>{mxw("mailboxes.placement.advice.spam")}</p>;
  if (results.includes("missing")) return <p>{mxw("mailboxes.placement.advice.missing")}</p>;
  if (!test.finished) return <p>{mxw("mailboxes.placement.advice.waiting")}</p>;
  return null;
}

export function PlacementDialog({
  mailbox,
  onClose,
}: {
  mailbox: MailboxHealth;
  onClose: () => void;
}) {
  const choice = useTestChoice();
  const tests = usePlacementTests(mailbox.id);
  const start = usePlacementStart();
  const items = tests.data?.items ?? [];
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    start.mutate(
      { path: { id: mailbox.id }, body: choice.body },
      {
        onSuccess: ({ copies }) => {
          toast(mxw("mailboxes.placement.sent", { count: copies.length }));
        },
      },
    );
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent>
        <form onSubmit={submit}>
          <DialogBody>
            <DialogTitle>
              {mxw("mailboxes.placement.title", { address: mailbox.address })}
            </DialogTitle>
            <DialogDescription>{mxw("mailboxes.placement.text")}</DialogDescription>
            <TestChoiceFields choice={choice} />
            <ApiProblem area="mailboxes" error={choice.error ?? start.error ?? tests.error} />
            {tests.isPending ? (
              <Loading shape="row" label={mxw("mailboxes.placement.loading")} />
            ) : null}
            {items[0] === undefined ? null : <Advice test={items[0]} />}
            {items.map((test) => (
              <Result key={test.id} test={test} />
            ))}
          </DialogBody>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button">{t("app.close")}</Button>
            </DialogClose>
            <Button
              type="submit"
              variant="primary"
              busy={start.isPending}
              disabled={start.isPending}
            >
              {mxw("mailboxes.placement.send")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
