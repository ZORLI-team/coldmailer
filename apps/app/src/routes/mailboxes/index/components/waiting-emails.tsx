/**
 * "Waiting to send" (CR-202): the approved emails that are due and have not
 * left, with what each waits for and about when it should go.
 */
import { SEND_QUEUE_SHOWN } from "@ce/core/constants";
import { APP_ROUTES } from "@ce/core/app-routes";
import {
  Button,
  Loading,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableStack,
  TextLink,
} from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { OwnTimeNote } from "../../../../components/time-zone/own-time.tsx";
import { momentForBoth } from "../../../../components/time-zone/their-time.ts";
import { wtw } from "../../../../components/waiting/messages.ts";
import { useWaitingEmails, type WaitingEmail } from "../../../../components/waiting/waiting.ts";
import { formatCount } from "../../../../lib/format.ts";

function Row({ email }: { email: WaitingEmail }) {
  const step =
    email.step === 1 ? wtw("waiting.first") : wtw("waiting.followUp", { number: email.step - 1 });
  return (
    <TableRow>
      <TableCell>
        <TableStack
          primary={email.name ?? email.email}
          secondary={
            email.campaignId === null ? undefined : (
              <TextLink asChild size="small">
                <Link to={APP_ROUTES.campaign} params={{ id: email.campaignId }}>
                  {email.campaignName}
                </Link>
              </TextLink>
            )
          }
        />
      </TableCell>
      <TableCell>
        <TableStack
          primary={step}
          secondary={wtw("waiting.from", { mailbox: email.mailboxAddress })}
        />
      </TableCell>
      <TableCell>{wtw(`waiting.${email.waitsFor}`)}</TableCell>
      <TableCell>
        {email.expectedAt === null
          ? wtw("waiting.unknown")
          : momentForBoth(email.expectedAt, email.timeZone)}
      </TableCell>
    </TableRow>
  );
}

export function WaitingEmails() {
  const waiting = useWaitingEmails();
  const [all, setAll] = useState(false);
  let body;
  if (waiting.isPending) body = <Loading shape="list" label={wtw("waiting.loading")} />;
  else if (waiting.isLoadingError) body = <ApiProblem area="mailboxes" error={waiting.error} />;
  else if (waiting.data.items.length === 0) body = <p>{wtw("waiting.none")}</p>;
  else {
    const { items, complete } = waiting.data;
    const shown = all ? items : items.slice(0, SEND_QUEUE_SHOWN);
    body = (
      <>
        <p>
          {wtw("waiting.text")} <OwnTimeNote />
        </p>
        <Table>
          <TableCaption>{wtw("waiting.caption")}</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead>{wtw("waiting.column.contact")}</TableHead>
              <TableHead>{wtw("waiting.column.email")}</TableHead>
              <TableHead>{wtw("waiting.column.why")}</TableHead>
              <TableHead>{wtw("waiting.column.when")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map((email) => (
              <Row key={email.enrollmentId} email={email} />
            ))}
          </TableBody>
        </Table>
        {shown.length < items.length ? (
          <div>
            <Button
              onClick={() => {
                setAll(true);
              }}
            >
              {wtw("waiting.all", { count: formatCount(items.length) })}
            </Button>
          </div>
        ) : null}
        {complete ? null : <p className="ui-small">{wtw("waiting.incomplete")}</p>}
      </>
    );
  }
  return (
    <section className="ce-app-settings" aria-label={wtw("waiting.heading")}>
      <h2 className="ui-title">{wtw("waiting.heading")}</h2>
      {body}
      <TextLink asChild standalone size="small">
        <Link to={APP_ROUTES.schedule}>{wtw("waiting.schedule")}</Link>
      </TextLink>
    </section>
  );
}
