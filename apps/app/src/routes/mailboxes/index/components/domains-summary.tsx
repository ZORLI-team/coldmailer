/**
 * The sending domains part of the Mailboxes screen (F-022): each domain's
 * MX, SPF, DKIM and DMARC results and whether it may send, with the way to
 * the Sending domains screen, where records are fixed and domains added. A
 * domain whose checks fail pauses its mailboxes (AC-F022-1, AC-F022-2); the
 * main domain is kept out of cold campaigns (AC-F022-3).
 */
import {
  Button,
  EmptyState,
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
  TextLink,
} from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { APP_ROUTES } from "@ce/core/app-routes";
import { useSendingDomains } from "../../../../lib/mailboxes.ts";
import { t } from "../../../../messages/index.ts";
import { mxw, type MailboxScreensWord } from "../../components/messages.ts";
import type { SendingDomain } from "../queries.ts";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";

const KINDS = ["mx", "spf", "dkim", "dmarc"] as const;
const KIND_LABEL: Readonly<Record<(typeof KINDS)[number], MailboxScreensWord>> = {
  mx: "sendingDomains.record.mx",
  spf: "sendingDomains.record.spf",
  dkim: "sendingDomains.record.dkim",
  dmarc: "sendingDomains.record.dmarc",
};

function Result({ domain, kind }: { domain: SendingDomain; kind: (typeof KINDS)[number] }) {
  const record = domain.records.find((each) => each.kind === kind);
  if (record === undefined)
    return <StatusChip quiet>{mxw("sendingDomains.result.unchecked")}</StatusChip>;
  if (record.status === "pass")
    return <StatusChip tone="positive">{mxw("sendingDomains.result.pass")}</StatusChip>;
  if (record.status === "lookup_failed")
    return <StatusChip tone="waiting">{mxw("sendingDomains.result.lookup_failed")}</StatusChip>;
  return <StatusChip tone="caution">{mxw(`sendingDomains.result.${record.status}`)}</StatusChip>;
}

function sendsOf(domain: SendingDomain): string {
  if (domain.main) return mxw("mailboxes.domains.main");
  if (domain.sendsPaused) return mxw("mailboxes.domains.paused");
  return mxw("mailboxes.domains.sending");
}

export function DomainsSummary() {
  const domains = useSendingDomains();
  let body;
  if (domains.isPending) body = <Loading shape="row" label={t("app.loading")} />;
  else if (domains.isLoadingError) body = <ApiProblem area="mailboxes" error={domains.error} />;
  else if (domains.data.items.length === 0)
    body = (
      <EmptyState
        title={mxw("mailboxes.domains.emptyTitle")}
        text={mxw("mailboxes.domains.emptyText")}
        action={
          <Button asChild variant="secondary">
            <Link to={APP_ROUTES.domains}>{mxw("sendingDomains.add.heading")}</Link>
          </Button>
        }
      />
    );
  else
    body = (
      <Table>
        <TableCaption>{mxw("mailboxes.domains.caption")}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>{mxw("sendingDomains.column.domain")}</TableHead>
            {KINDS.map((kind) => (
              <TableHead key={kind}>{mxw(KIND_LABEL[kind])}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {domains.data.items.map((domain) => (
            <TableRow key={domain.id}>
              <TableCell>
                <TableStack
                  primary={
                    <TextLink asChild>
                      <Link
                        to={APP_ROUTES.domains}
                        aria-label={mxw("mailboxes.domains.open", { domain: domain.domain })}
                      >
                        {domain.domain}
                      </Link>
                    </TextLink>
                  }
                  secondary={sendsOf(domain)}
                />
              </TableCell>
              {KINDS.map((kind) => (
                <TableCell key={kind}>
                  <Result domain={domain} kind={kind} />
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    );
  const main = domains.data?.mainDomain ?? null;
  return (
    <section className="ce-app-settings" aria-label={mxw("mailboxes.domains.heading")}>
      <div className="ce-mailboxes__head">
        <h2 className="ui-title">{mxw("mailboxes.domains.heading")}</h2>
        <TextLink asChild standalone size="small">
          <Link to={APP_ROUTES.domains}>{mxw("mailboxes.domains.manage")}</Link>
        </TextLink>
      </div>
      {body}
      <p className="ui-small">
        {main === null ? (
          <TextLink asChild standalone size="small">
            <Link to={APP_ROUTES.domains} hash="main-domain">
              {mxw("mailboxes.domains.noMain")}
            </Link>
          </TextLink>
        ) : (
          mxw("mailboxes.domains.mainBlocked", { domain: main })
        )}
      </p>
    </section>
  );
}
