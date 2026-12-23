/**
 * What every scheduling adapter does (CR-158): check that a delivery was
 * signed with the connection's secret, before it is parsed, and read it as
 * one booking notice. Nothing else in a delivery (titles, answers, notes,
 * phone numbers) leaves the adapter.
 */
export const SCHEDULING_PROVIDERS = Object.freeze(["calcom", "calendly"] as const);
export type SchedulingProviderId = (typeof SCHEDULING_PROVIDERS)[number];

export type BookingNotice =
  | {
      readonly kind: "booked";
      /** The tool's own id of the booking. */
      readonly externalId: string;
      /** The id the booking had before it was moved to another time, or null. */
      readonly replaces: string | null;
      /** Milliseconds since the epoch, or null when not said. */
      readonly startsAt: number | null;
      /** The attendees' addresses, lower case, who booked first; never the host's. */
      readonly attendees: readonly string[];
    }
  | { readonly kind: "cancelled"; readonly externalId: string }
  /** A test, or an event that neither books nor cancels. */
  | { readonly kind: "ignored" };

/** `expired`: signed outside the replay window. */
export type DeliveryCheck = "valid" | "unsigned" | "invalid" | "expired";

export interface Delivery {
  /** The raw request body, exactly as received. */
  readonly body: string;
  readonly headers: Headers;
  readonly secret: string;
  /** Milliseconds since the epoch. */
  readonly now: number;
}

export interface SchedulingAdapter {
  readonly id: SchedulingProviderId;
  /** The product's name, as people know it. */
  readonly name: string;
  verify(delivery: Delivery): Promise<DeliveryCheck>;
  /** Reads a verified body; 400 `booking.unreadable` when it is not the tool's. */
  read(body: string): BookingNotice;
}
