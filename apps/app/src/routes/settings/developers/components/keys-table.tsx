/** The API keys table: each key's name, role, when it was last used, and revoking it. */
import {
  Button,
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
import type { ApiKey } from "../queries.ts";
import { when } from "./labels.ts";

export interface KeysTableProps {
  keys: readonly ApiKey[];
  busy: boolean;
  onRevoke: (key: ApiKey) => void;
}

export function KeysTable({ keys, busy, onRevoke }: KeysTableProps) {
  return (
    <Table>
      <TableCaption>{t("developers.keys.caption")}</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>{t("developers.keys.name")}</TableHead>
          <TableHead>{t("developers.keys.state")}</TableHead>
          <TableHead aria-label={t("developers.actions")} />
        </TableRow>
      </TableHeader>
      <TableBody>
        {keys.map((key) => (
          <TableRow key={key.id}>
            <TableCell>
              <TableStack
                primary={key.name}
                secondary={t("developers.keys.detail", {
                  role: key.role,
                  prefix: key.prefix,
                  used: key.lastUsedAt === null ? t("developers.keys.never") : when(key.lastUsedAt),
                })}
              />
            </TableCell>
            <TableCell>
              <StatusChip tone={key.revokedAt === null ? "positive" : "waiting"}>
                {t(key.revokedAt === null ? "developers.keys.active" : "developers.keys.revoked")}
              </StatusChip>
            </TableCell>
            <TableCell>
              {key.revokedAt === null ? (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={busy}
                  aria-label={t("developers.keys.revokeOne", { name: key.name })}
                  onClick={() => {
                    onRevoke(key);
                  }}
                >
                  {t("developers.keys.revoke")}
                </Button>
              ) : null}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
