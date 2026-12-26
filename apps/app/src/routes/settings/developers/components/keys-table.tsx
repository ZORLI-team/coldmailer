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
import { useAges } from "../../../../lib/ages.ts";
import { dvw } from "./messages.ts";
import type { ApiKey } from "../queries.ts";

export interface KeysTableProps {
  keys: readonly ApiKey[];
  busy: boolean;
  onRevoke: (key: ApiKey) => void;
}

export function KeysTable({ keys, busy, onRevoke }: KeysTableProps) {
  const { moment } = useAges();
  return (
    <Table>
      <TableCaption>{dvw("developers.keys.caption")}</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>{dvw("developers.keys.name")}</TableHead>
          <TableHead>{dvw("developers.keys.state")}</TableHead>
          <TableHead aria-label={dvw("developers.actions")} />
        </TableRow>
      </TableHeader>
      <TableBody>
        {keys.map((key) => (
          <TableRow key={key.id}>
            <TableCell>
              <TableStack
                primary={key.name}
                secondary={dvw("developers.keys.detail", {
                  role: key.role,
                  prefix: key.prefix,
                  used:
                    key.lastUsedAt === null ? dvw("developers.keys.never") : moment(key.lastUsedAt),
                })}
              />
            </TableCell>
            <TableCell>
              <StatusChip tone={key.revokedAt === null ? "positive" : "waiting"}>
                {dvw(key.revokedAt === null ? "developers.keys.active" : "developers.keys.revoked")}
              </StatusChip>
            </TableCell>
            <TableCell>
              {key.revokedAt === null ? (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={busy}
                  aria-label={dvw("developers.keys.revokeOne", { name: key.name })}
                  onClick={() => {
                    onRevoke(key);
                  }}
                >
                  {dvw("developers.keys.revoke")}
                </Button>
              ) : null}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
