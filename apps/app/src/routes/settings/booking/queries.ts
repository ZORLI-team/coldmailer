/**
 * Settings: booked meetings' data (CR-158): the workspace's Cal.com and
 * Calendly connections, and adding and removing one, which refresh them.
 */
import {
  useAddBookingConnection,
  useListBookingConnections,
  useRemoveBookingConnection,
  type Schemas,
} from "@ce/client";
import { useQueryClient } from "@tanstack/react-query";
import { useWorkspaceChosen } from "../../../lib/workspace-chosen.ts";

export type BookingConnection = Schemas.BookingConnection;

export function useBookingConnections() {
  return useListBookingConnections({}, { enabled: useWorkspaceChosen() });
}

export function useBookingChanges() {
  const queryClient = useQueryClient();
  const onSuccess = () => queryClient.invalidateQueries({ queryKey: ["listBookingConnections"] });
  return {
    add: useAddBookingConnection({ onSuccess }),
    remove: useRemoveBookingConnection({ onSuccess }),
  };
}

export type BookingChanges = ReturnType<typeof useBookingChanges>;
