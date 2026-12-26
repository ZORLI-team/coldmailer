/**
 * `/settings/booking` (CR-158): the Cal.com and Calendly accounts people
 * book this workspace in. A booking by someone it wrote to marks the
 * meeting as booked and stops the emails to their company. Owners and
 * Admins connect and remove; everyone sees what is connected.
 */
import { EmptyState, Loading, toast } from "@ce/ui";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { ConfirmDialog } from "../../../components/confirm-dialog.tsx";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { useBookingStyles } from "../../../styles/screens/booking.ts";
import { SettingsHeader } from "../components/settings-header.tsx";
import { SettingsLock } from "../components/settings-lock.tsx";
import { ConnectCalcom } from "./components/connect-calcom.tsx";
import { ConnectCalendly } from "./components/connect-calendly.tsx";
import { ConnectionsTable } from "./components/connections-table.tsx";
import { bkw } from "./components/messages.ts";
import { useBookingChanges, useBookingConnections, type BookingConnection } from "./queries.ts";

export const Route = createFileRoute("/settings/booking/")({ component: BookingScreen });

function Connected({ onRemove }: { onRemove: (connection: BookingConnection) => void }) {
  const connections = useBookingConnections();
  if (connections.isPending) return <Loading shape="list" label={bkw("booking.loading")} />;
  if (connections.isLoadingError) return <ApiProblem area="booking" error={connections.error} />;
  const { items } = connections.data;
  if (items.length === 0)
    return <EmptyState title={bkw("booking.emptyTitle")} text={bkw("booking.emptyText")} />;
  return (
    <section className="ce-app-settings" aria-label={bkw("booking.list")}>
      <h2 className="ui-title">{bkw("booking.list")}</h2>
      <ConnectionsTable connections={items} onRemove={onRemove} />
    </section>
  );
}

function BookingScreen() {
  useBookingStyles();
  const calcom = useBookingChanges();
  const calendly = useBookingChanges();
  const [removing, setRemoving] = useState<BookingConnection | null>(null);
  const { remove } = calcom;
  return (
    <div className="ce-app-page ce-settings">
      <SettingsHeader title={bkw("booking.title")} text={bkw("booking.text")} />
      <SettingsLock>
        <Connected onRemove={setRemoving} />
        <ConnectCalcom add={calcom.add} />
        <ConnectCalendly add={calendly.add} />
      </SettingsLock>
      <ApiProblem area="booking" error={remove.error} />
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
        title={bkw("booking.removeTitle", { name: removing?.label ?? "" })}
        text={bkw("booking.removeText")}
        confirmLabel={bkw("booking.remove")}
        caution
        busy={remove.isPending}
        onConfirm={() => {
          if (removing === null) return;
          remove.mutate(
            { path: { id: removing.id } },
            {
              onSuccess: () => toast(bkw("booking.removed")),
              onSettled: () => {
                setRemoving(null);
              },
            },
          );
        }}
      />
    </div>
  );
}
