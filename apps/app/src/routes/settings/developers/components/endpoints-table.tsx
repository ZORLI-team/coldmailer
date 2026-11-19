/**
 * The webhook endpoints table: each address with the events it takes and
 * whether it is on, and its actions: see deliveries, send a test, turn off
 * or on, remove.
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
import type { WebhookEndpoint } from "../queries.ts";

export interface EndpointsTableProps {
  endpoints: readonly WebhookEndpoint[];
  busy: boolean;
  onShow: (endpoint: WebhookEndpoint) => void;
  onTest: (endpoint: WebhookEndpoint) => void;
  onToggle: (endpoint: WebhookEndpoint) => void;
  onRemove: (endpoint: WebhookEndpoint) => void;
}

export function EndpointsTable(props: EndpointsTableProps) {
  const { endpoints, busy } = props;
  const item = (label: string, act: (endpoint: WebhookEndpoint) => void, at: WebhookEndpoint) => (
    <DropdownMenuItem
      onSelect={() => {
        act(at);
      }}
    >
      {label}
    </DropdownMenuItem>
  );
  return (
    <Table>
      <TableCaption>{t("developers.endpoints.caption")}</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>{t("developers.endpoints.url")}</TableHead>
          <TableHead>{t("developers.endpoints.state")}</TableHead>
          <TableHead aria-label={t("developers.actions")} />
        </TableRow>
      </TableHeader>
      <TableBody>
        {endpoints.map((endpoint) => (
          <TableRow key={endpoint.id}>
            <TableCell>
              <TableStack primary={endpoint.url} secondary={endpoint.events.join(", ")} />
            </TableCell>
            <TableCell>
              <StatusChip tone={endpoint.enabled ? "positive" : "waiting"}>
                {t(endpoint.enabled ? "developers.endpoints.on" : "developers.endpoints.off")}
              </StatusChip>
            </TableCell>
            <TableCell>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="quiet"
                    size="sm"
                    disabled={busy}
                    aria-label={t("developers.actionsFor", { name: endpoint.url })}
                  >
                    <Icon name="moreActions" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {item(t("developers.endpoints.show"), props.onShow, endpoint)}
                  {endpoint.enabled
                    ? item(t("developers.endpoints.test"), props.onTest, endpoint)
                    : null}
                  {item(
                    t(
                      endpoint.enabled
                        ? "developers.endpoints.turnOff"
                        : "developers.endpoints.turnOn",
                    ),
                    props.onToggle,
                    endpoint,
                  )}
                  {item(t("developers.endpoints.remove"), props.onRemove, endpoint)}
                </DropdownMenuContent>
              </DropdownMenu>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
