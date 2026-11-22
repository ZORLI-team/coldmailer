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
import { t } from "../../../../messages/index.ts";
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
      <TableCaption>{t("providerApps.caption")}</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>{t("providerApps.column.app")}</TableHead>
          <TableHead>{t("providerApps.column.sharedBy")}</TableHead>
          <TableHead>{t("providerApps.column.mailboxes")}</TableHead>
          <TableHead>
            {t("providerApps.column.failures", { hours: PROVIDER_APP_FAILURE_WINDOW_HOURS })}
          </TableHead>
          <TableHead>{t("providerApps.column.status")}</TableHead>
          <TableHead aria-label={t("providerApps.column.actions")} />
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
              <TableCell>{t(`providerApps.scope.${app.scope}`)}</TableCell>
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
                        aria-label={t("providerApps.actionsFor", { name: app.name })}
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
                        {t("providerApps.edit")}
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onSelect={() => {
                          onToggle(app);
                        }}
                      >
                        {app.disabled ? t("providerApps.enable") : t("providerApps.disable")}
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
