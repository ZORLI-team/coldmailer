/**
 * The provider apps a workspace may use (AC-F017-3, AC-F017-4): the
 * workspace's own first, then the instance's, with who shares each, the
 * mailboxes using it, refresh failures in the last 24 hours and its status.
 * Each row's actions edit it, or disable or enable it.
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
import { PROVIDER_APP_FAILURE_WINDOW_HOURS } from "@ce/core/constants";
import { paw } from "./messages.ts";
import type { ProviderApp } from "../queries.ts";
import { failuresOf, statusOf, summaryOf } from "./labels.ts";

export interface AppsTableProps {
  apps: readonly ProviderApp[];
  /** Whether this person may change the app (instance apps: instance admins only). */
  canChange: (app: ProviderApp) => boolean;
  onEdit: (app: ProviderApp) => void;
  onToggle: (app: ProviderApp) => void;
}

export function AppsTable({ apps, canChange, onEdit, onToggle }: AppsTableProps) {
  return (
    <Table>
      <TableCaption>{paw("providerApps.caption")}</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>{paw("providerApps.column.app")}</TableHead>
          <TableHead>{paw("providerApps.column.sharedBy")}</TableHead>
          <TableHead>{paw("providerApps.column.mailboxes")}</TableHead>
          <TableHead>
            {paw("providerApps.column.failures", { hours: PROVIDER_APP_FAILURE_WINDOW_HOURS })}
          </TableHead>
          <TableHead>{paw("providerApps.column.status")}</TableHead>
          <TableHead aria-label={paw("providerApps.column.actions")} />
        </TableRow>
      </TableHeader>
      <TableBody>
        {apps.map((app) => {
          const status = statusOf(app);
          return (
            <TableRow key={app.id}>
              <TableCell>
                <TableStack primary={app.name} secondary={summaryOf(app)} />
              </TableCell>
              <TableCell>{paw(`providerApps.scope.${app.scope}`)}</TableCell>
              <TableCell>{app.health.mailboxes}</TableCell>
              <TableCell>{failuresOf(app)}</TableCell>
              <TableCell>
                <StatusChip tone={status.tone} quiet={app.disabled}>
                  {status.label}
                </StatusChip>
              </TableCell>
              <TableCell>
                {canChange(app) ? (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="quiet"
                        size="sm"
                        aria-label={paw("providerApps.actionsFor", { name: app.name })}
                      >
                        <Icon name="moreActions" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem
                        onSelect={() => {
                          onEdit(app);
                        }}
                      >
                        {paw("providerApps.edit")}
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onSelect={() => {
                          onToggle(app);
                        }}
                      >
                        {app.disabled ? paw("providerApps.enable") : paw("providerApps.disable")}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                ) : null}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
