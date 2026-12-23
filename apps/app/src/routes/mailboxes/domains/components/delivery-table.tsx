/**
 * How each domain's email was received lately (CR-169): what it sent, and how
 * much bounced, was refused by spam filters, soft bounced or was reported as
 * spam. The reports are only those a provider sent and Gmail sends none, so
 * they are shown as a count, never as a spam rate; Gmail's own rate is one
 * link away in Google Postmaster Tools.
 */
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TextLink,
} from "@ce/ui";
import { mxw } from "../../components/messages.ts";
import type { SendingDomain } from "../queries.ts";

const POSTMASTER_TOOLS = "https://postmaster.google.com/";
const YAHOO_REPORTS = "https://senders.yahooinc.com/complaint-feedback-loop";
const PROBLEMS = ["bounced", "refused", "softBounced", "complained"] as const;

export function DeliveryTable({ domains }: { domains: readonly SendingDomain[] }) {
  const days = domains[0]?.delivery.windowDays;
  if (days === undefined) return null;
  return (
    <section className="ce-app-settings" aria-label={mxw("sendingDomains.delivery.heading")}>
      <h2 className="ui-title">{mxw("sendingDomains.delivery.heading")}</h2>
      <p>{mxw("sendingDomains.delivery.text")}</p>
      <Table>
        <TableCaption>{mxw("sendingDomains.delivery.caption", { days })}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>{mxw("sendingDomains.column.domain")}</TableHead>
            <TableHead>{mxw("sendingDomains.delivery.sent", { days })}</TableHead>
            {PROBLEMS.map((problem) => (
              <TableHead key={problem}>{mxw(`sendingDomains.delivery.${problem}`)}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {domains.map(({ id, domain, delivery }) => (
            <TableRow key={id}>
              <TableCell>{domain}</TableCell>
              <TableCell>{delivery.sent}</TableCell>
              {PROBLEMS.map((problem) => (
                <TableCell key={problem}>{delivery[problem]}</TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <p className="ui-small">
        {mxw("sendingDomains.delivery.gmail")}{" "}
        <TextLink href={POSTMASTER_TOOLS} target="_blank" rel="noreferrer">
          {mxw("sendingDomains.delivery.gmailLink")}
        </TextLink>
      </p>
      <p className="ui-small">
        {mxw("sendingDomains.delivery.yahoo")}{" "}
        <TextLink href={YAHOO_REPORTS} target="_blank" rel="noreferrer">
          {mxw("sendingDomains.delivery.yahooLink")}
        </TextLink>
      </p>
    </section>
  );
}
