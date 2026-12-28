/**
 * Whether a public blocklist names each domain (CR-252). Only a list that
 * allows it is asked by itself; Spamhaus, which most providers use, is one
 * link away, since it does not allow free automatic checks for business use.
 */
import {
  Banner,
  StatusChip,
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

const SPAMHAUS = "https://check.spamhaus.org/";
const NORDSPAM = "https://www.nordspam.com/";

const isListed = ({ blocklists }: SendingDomain) =>
  blocklists.some(({ status }) => status === "listed");

/** Stands above the table, where someone looks first. */
export function ListedDomains({ domains }: { domains: readonly SendingDomain[] }) {
  return domains.filter(isListed).map(({ id, domain }) => (
    <Banner key={id}>
      <strong>{mxw("sendingDomains.blocklist.listedTitle", { domain })}</strong>{" "}
      {mxw("sendingDomains.blocklist.listedText")}{" "}
      <TextLink href={NORDSPAM} target="_blank" rel="noreferrer">
        {mxw("sendingDomains.blocklist.open")}
      </TextLink>
    </Banner>
  ));
}

const TONE = { clear: "positive", listed: "caution", unknown: "waiting" } as const;

function Status({ status }: { status: keyof typeof TONE | undefined }) {
  if (status === undefined)
    return <StatusChip quiet>{mxw("sendingDomains.result.unchecked")}</StatusChip>;
  return <StatusChip tone={TONE[status]}>{mxw(`sendingDomains.blocklist.${status}`)}</StatusChip>;
}

export function Blocklists({ domains }: { domains: readonly SendingDomain[] }) {
  return (
    <section className="ce-app-settings" aria-label={mxw("sendingDomains.blocklist.heading")}>
      <h2 className="ui-title">{mxw("sendingDomains.blocklist.heading")}</h2>
      <p>{mxw("sendingDomains.blocklist.text")}</p>
      <Table>
        <TableCaption>{mxw("sendingDomains.blocklist.caption")}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>{mxw("sendingDomains.column.domain")}</TableHead>
            <TableHead>{mxw("sendingDomains.blocklist.nordspam")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {domains.map(({ id, domain, blocklists }) => (
            <TableRow key={id}>
              <TableCell>{domain}</TableCell>
              <TableCell>
                <Status status={blocklists[0]?.status} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <p className="ui-small">
        {mxw("sendingDomains.blocklist.spamhaus")}{" "}
        <TextLink href={SPAMHAUS} target="_blank" rel="noreferrer">
          {mxw("sendingDomains.blocklist.spamhausLink")}
        </TextLink>
      </p>
    </section>
  );
}
