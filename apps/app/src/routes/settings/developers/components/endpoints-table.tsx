/**
 * The webhook endpoints table: each address with the events it takes and
 * whether it is on, failing (since when) or turned off for failing (CR-139),
 * and its actions: see deliveries, send a test, turn off or on, remove.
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
import { useAges } from "../../../../lib/ages.ts";
import { dvw } from "./messages.ts";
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
      <TableCaption>{dvw("developers.endpoints.caption")}</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>{dvw("developers.endpoints.url")}</TableHead>
          <TableHead>{dvw("developers.endpoints.state")}</TableHead>
          <TableHead aria-label={dvw("developers.actions")} />
        </TableRow>
      </TableHeader>
      <TableBody>
        {endpoints.map((endpoint) => (
          <TableRow key={endpoint.id}>
            <TableCell>
              <TableStack primary={endpoint.url} secondary={endpoint.events.join(", ")} />
            </TableCell>
            <TableCell>
              <EndpointState endpoint={endpoint} />
            </TableCell>
            <TableCell>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="quiet"
                    size="sm"
                    disabled={busy}
                    aria-label={dvw("developers.actionsFor", { name: endpoint.url })}
                  >
                    <Icon name="moreActions" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {item(dvw("developers.endpoints.show"), props.onShow, endpoint)}
                  {endpoint.enabled
                    ? item(dvw("developers.endpoints.test"), props.onTest, endpoint)
                    : null}
                  {item(
                    dvw(
                      endpoint.enabled
                        ? "developers.endpoints.turnOff"
                        : "developers.endpoints.turnOn",
                    ),
                    props.onToggle,
                    endpoint,
                  )}
                  {item(dvw("developers.endpoints.remove"), props.onRemove, endpoint)}
                </DropdownMenuContent>
              </DropdownMenu>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/** On, failing since when, off, or turned off for failing, with a note saying what happens. */
function EndpointState({ endpoint }: { endpoint: WebhookEndpoint }) {
  const { moment } = useAges();
  const since = endpoint.failingSince === null ? "" : moment(endpoint.failingSince);
  if (!endpoint.enabled && endpoint.disabledReason === "failing")
    return (
      <TableStack
        primary={<StatusChip tone="critical">{dvw("developers.endpoints.turnedOff")}</StatusChip>}
        secondary={dvw("developers.endpoints.turnedOffNote", { since })}
      />
    );
  if (endpoint.enabled && endpoint.failingSince !== null)
    return (
      <TableStack
        primary={
          <StatusChip tone="caution">{dvw("developers.endpoints.failing", { since })}</StatusChip>
        }
        secondary={dvw("developers.endpoints.failingNote", { since })}
      />
    );
  return (
    <StatusChip tone={endpoint.enabled ? "positive" : "waiting"}>
      {dvw(endpoint.enabled ? "developers.endpoints.on" : "developers.endpoints.off")}
    </StatusChip>
  );
}
