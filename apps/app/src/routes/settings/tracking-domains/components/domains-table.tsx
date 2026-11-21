/**
 * The tracking domains table: each hostname with where its home page sends
 * visitors, its status (Pending, Active, Paused) and its actions: check
 * now, or remove.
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
import type { TrackingDomain } from "../queries.ts";
import { STATUS } from "./labels.ts";

export interface DomainsTableProps {
  domains: readonly TrackingDomain[];
  busy: boolean;
  onCheck: (domain: TrackingDomain) => void;
  onRemove: (domain: TrackingDomain) => void;
}

export function DomainsTable({ domains, busy, onCheck, onRemove }: DomainsTableProps) {
  return (
    <Table>
      <TableCaption>{t("trackingDomains.caption")}</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>{t("trackingDomains.column.hostname")}</TableHead>
          <TableHead>{t("trackingDomains.column.status")}</TableHead>
          <TableHead aria-label={t("trackingDomains.column.actions")} />
        </TableRow>
      </TableHeader>
      <TableBody>
        {domains.map((domain) => {
          const status = STATUS[domain.status];
          return (
            <TableRow key={domain.id}>
              <TableCell>
                <TableStack
                  primary={domain.hostname}
                  secondary={t("trackingDomains.website", { website: domain.websiteUrl })}
                />
              </TableCell>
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
                      aria-label={t("trackingDomains.actionsFor", { hostname: domain.hostname })}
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
                      {t("trackingDomains.checkNow")}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onSelect={() => {
                        onRemove(domain);
                      }}
                    >
                      {t("trackingDomains.remove")}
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
