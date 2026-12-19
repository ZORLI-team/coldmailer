/**
 * The tracking domains table: each hostname with where its home page sends
 * visitors, its status (Pending, Active, Paused) and its actions: check
 * now, change the website its home page sends to (CR-145), or remove.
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
import { tdw } from "./messages.ts";
import type { TrackingDomain } from "../queries.ts";
import { STATUS } from "./labels.ts";

export interface DomainsTableProps {
  domains: readonly TrackingDomain[];
  busy: boolean;
  onCheck: (domain: TrackingDomain) => void;
  onRemove: (domain: TrackingDomain) => void;
  onWebsite: (domain: TrackingDomain) => void;
}

export function DomainsTable({ domains, busy, onCheck, onRemove, onWebsite }: DomainsTableProps) {
  return (
    <Table>
      <TableCaption>{tdw("trackingDomains.caption")}</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>{tdw("trackingDomains.column.hostname")}</TableHead>
          <TableHead>{tdw("trackingDomains.column.status")}</TableHead>
          <TableHead aria-label={tdw("trackingDomains.column.actions")} />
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
                  secondary={tdw("trackingDomains.website", { website: domain.websiteUrl })}
                />
              </TableCell>
              <TableCell>
                <StatusChip tone={status.tone}>{tdw(status.label)}</StatusChip>
              </TableCell>
              <TableCell>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="quiet"
                      size="sm"
                      disabled={busy}
                      aria-label={tdw("trackingDomains.actionsFor", { hostname: domain.hostname })}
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
                      {tdw("trackingDomains.checkNow")}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onSelect={() => {
                        onWebsite(domain);
                      }}
                    >
                      {tdw("trackingDomains.changeWebsite")}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onSelect={() => {
                        onRemove(domain);
                      }}
                    >
                      {tdw("trackingDomains.remove")}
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
