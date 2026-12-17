/**
 * `/mailboxes/connect` (F-018 screens: Connect a mailbox; a wizard since
 * T-093, CR-114, board MailboxWizard): pick the provider, then sign in to
 * Google or Microsoft through a provider app (here, or with a one-time link
 * opened in another browser) or fill in the SMTP and IMAP form, choosing
 * whether the mailbox is private or shared; then the mailbox is ready and
 * its sending ramps up. The OAuth callback sends people back here with
 * `connected` or `problem`; the mailboxes connected so far are listed on the
 * first step, where the owner can remove one.
 */
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { ConnectWizard } from "./components/connect-wizard.tsx";
import type { ConnectSearch } from "./components/steps.ts";

/**
 * A value the API's OAuth callback writes into the address as plain text
 * (`reconnected=1`): the router reads search values as JSON, so `1` arrives
 * as a number. Read any scalar as its text, and drop anything else rather
 * than failing the page.
 */
const returned = z
  .preprocess(
    (value) => (typeof value === "number" || typeof value === "boolean" ? String(value) : value),
    z.string().optional(),
  )
  .catch(undefined);

const searchSchema = z.object({
  provider: z.enum(["google", "microsoft", "smtp"]).optional().catch(undefined),
  connected: returned,
  reconnected: returned,
  problem: returned,
});

export const Route = createFileRoute("/mailboxes/connect/")({
  validateSearch: searchSchema,
  component: ConnectMailboxScreen,
});

function ConnectMailboxScreen() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/mailboxes/connect/" });
  return (
    <ConnectWizard
      search={search}
      go={(next: ConnectSearch) => {
        void navigate({ search: next });
      }}
    />
  );
}
