/**
 * Shared inboxes a company's pages show (CR-172), such as `info@` or
 * `sales@`: nobody's own address, so contact finding never gives one to a
 * person. It is offered beside a person without an address, for someone to
 * choose.
 */

/** The parts before the `@` that name a shared inbox, the ones most likely to be read first. */
const SHARED: readonly string[] = [
  "hello",
  "info",
  "contact",
  "contactus",
  "contact-us",
  "enquiries",
  "enquiry",
  "inquiries",
  "office",
  "team",
  "mail",
  "email",
  "hi",
  "sales",
  "admin",
  "reception",
  "studio",
  "general",
  "marketing",
  "press",
  "media",
  "accounts",
  "billing",
  "finance",
  "support",
  "help",
  "service",
  "jobs",
  "careers",
  "hr",
];

/** Never offered: an email there would reach nobody who can answer it. */
const NEVER_OFFERED: ReadonlySet<string> = new Set([
  "support",
  "help",
  "jobs",
  "careers",
  "hr",
  "billing",
]);

const localPart = (address: string) => address.slice(0, address.lastIndexOf("@")).toLowerCase();

export function isSharedAddress(address: string): boolean {
  return SHARED.includes(localPart(address));
}

/** The shared inbox to offer among the addresses the pages show, or null. */
export function sharedAddressAmong(addresses: readonly string[]): string | null {
  for (const local of SHARED) {
    if (NEVER_OFFERED.has(local)) continue;
    const found = addresses.find((address) => localPart(address) === local);
    if (found !== undefined) return found;
  }
  return null;
}
