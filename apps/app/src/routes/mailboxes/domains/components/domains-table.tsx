/**
 * The sending domains table (design/screens/Mailboxes.dc.html, Sending
 * domains): each domain with its mailboxes, MX, SPF, DKIM and DMARC
 * results and status, and its actions: check now, or remove.
 */
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Icon,
  StatusChip,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableStack,
} from "@ce/ui";
import { t } from "../../../../messages/index.ts";
import type { SendingDomain } from "../queries.ts";
import { RECORD_LABEL, RESULT, statusOf } from "./labels.ts";

const KINDS = ["mx", "spf", "dkim", "dmarc"] as const;

export interface DomainsTableProps {
  domains: readonly SendingDomain[];
  busy: boolean;
  onCheck: (domain: SendingDomain) => void;
  onRemove: (domain: SendingDomain) => void;
}

function mailboxesOf(domain: SendingDomain): string {
  const { addresses, max } = domain.mailboxes;
  if (addresses.length > max)
    return t("sendingDomains.mailboxes.over", { count: addresses.length, max });
  return t("sendingDomains.mailboxes.count", { count: addresses.length, max });
}

function ResultCell({ domain, kind }: { domain: SendingDomain; kind: (typeof KINDS)[number] }) {
  const record = domain.records.find((each) => each.kind === kind);
  if (record === undefined)
    return <StatusChip quiet>{t("sendingDomains.result.unchecked")}</StatusChip>;
  const result = RESULT[record.status];
  return <StatusChip tone={result.tone}>{t(result.label)}</StatusChip>;
}

export function DomainsTable({ domains, busy, onCheck, onRemove }: DomainsTableProps) {
  return (
    <Table>
      <TableCaption>{t("sendingDomains.caption")}</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>{t("sendingDomains.column.domain")}</TableHead>
          {KINDS.map((kind) => (
            <TableHead key={kind}>{t(RECORD_LABEL[kind])}</TableHead>
          ))}
          <TableHead>{t("sendingDomains.column.status")}</TableHead>
          <TableHead aria-label={t("sendingDomains.column.actions")} />
        </TableRow>
      </TableHeader>
      <TableBody>
        {domains.map((domain) => {
          const status = statusOf(domain);
          return (
            <TableRow key={domain.id}>
              <TableCell>
                <TableStack primary={domain.domain} secondary={mailboxesOf(domain)} />
              </TableCell>
              {KINDS.map((kind) => (
                <TableCell key={kind}>
                  <ResultCell domain={domain} kind={kind} />
                </TableCell>
              ))}
              <TableCell>
                <StatusChip tone={status.tone}>{t(status.label)}</StatusChip>
              </TableCell>
              <TableCell>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="quiet"
                      size="sm"
                      disabled={busy}
                      aria-label={t("sendingDomains.actionsFor", { domain: domain.domain })}
                    >
                      <Icon name="moreActions" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem
                      onSelect={() => {
                        onCheck(domain);
                      }}
                    >
                      {t("sendingDomains.checkNow")}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onSelect={() => {
                        onRemove(domain);
                      }}
                    >
                      {t("sendingDomains.remove")}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
