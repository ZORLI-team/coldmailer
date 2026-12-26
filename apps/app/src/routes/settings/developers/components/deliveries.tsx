/**
 * An endpoint's delivery log (AC-F048-2): each delivery, newest first, with
 * its event, outcome, attempts and the endpoint's last answer, and a button
 * to send it again now (same event id and body).
 */
import {
  Button,
  EmptyState,
  Loading,
  toast,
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
import { useDeliveries, type DeveloperChanges, type WebhookEndpoint } from "../queries.ts";
import { DELIVERY_STATUS } from "./labels.ts";
import { NextPageButton } from "../../../../components/next-page-button.tsx";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";

export interface DeliveriesProps {
  endpoint: WebhookEndpoint;
  replay: DeveloperChanges["replay"];
}

export function Deliveries({ endpoint, replay }: DeliveriesProps) {
  const { moment } = useAges();
  const deliveries = useDeliveries(endpoint.id);
  const heading = dvw("developers.deliveries.heading", { url: endpoint.url });
  let body;
  if (deliveries.isPending) body = <Loading shape="list" label={dvw("developers.loading")} />;
  else if (deliveries.data === undefined)
    body = <ApiProblem area="developers" error={deliveries.error} />;
  else if (deliveries.items.length === 0)
    body = (
      <EmptyState
        title={dvw("developers.deliveries.emptyTitle")}
        text={dvw("developers.deliveries.emptyText")}
      />
    );
  else
    body = (
      <Table
        end={
          <NextPageButton pages={deliveries} area="developers" auto={false}>
            {dvw("developers.deliveries.more")}
          </NextPageButton>
        }
      >
        <TableCaption>{heading}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>{dvw("developers.deliveries.event")}</TableHead>
            <TableHead>{dvw("developers.deliveries.outcome")}</TableHead>
            <TableHead aria-label={dvw("developers.actions")} />
          </TableRow>
        </TableHeader>
        <TableBody>
          {deliveries.items.map((delivery) => {
            const status = DELIVERY_STATUS[delivery.status];
            const answer =
              delivery.responseStatus === null
                ? (delivery.error ?? "")
                : dvw("developers.deliveries.answer", { status: delivery.responseStatus });
            return (
              <TableRow key={delivery.id}>
                <TableCell>
                  <TableStack
                    primary={delivery.eventType}
                    secondary={dvw("developers.deliveries.when", {
                      at: moment(delivery.createdAt),
                      id: delivery.eventId,
                    })}
                  />
                </TableCell>
                <TableCell>
                  <TableStack
                    primary={<StatusChip tone={status.tone}>{dvw(status.label)}</StatusChip>}
                    secondary={dvw(
                      delivery.attempts === 1
                        ? "developers.deliveries.attemptOne"
                        : "developers.deliveries.attempts",
                      { attempts: delivery.attempts, answer },
                    )}
                  />
                </TableCell>
                <TableCell>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={replay.isPending || !endpoint.enabled}
                    aria-label={dvw("developers.deliveries.replayOne", {
                      event: delivery.eventType,
                    })}
                    onClick={() => {
                      replay.mutate(
                        { path: { id: endpoint.id, deliveryId: delivery.id } },
                        {
                          onSuccess: () => {
                            toast(dvw("developers.deliveries.replayed"));
                          },
                        },
                      );
                    }}
                  >
                    {dvw("developers.deliveries.replay")}
                  </Button>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    );
  return (
    <section className="ce-app-settings" aria-label={heading}>
      <h3 className="ui-heading">{heading}</h3>
      {body}
      <ApiProblem area="developers" error={replay.error} />
    </section>
  );
}
