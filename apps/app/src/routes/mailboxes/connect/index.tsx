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

const searchSchema = z.object({
  provider: z.enum(["google", "microsoft", "smtp"]).optional().catch(undefined),
  connected: z.string().optional(),
  reconnected: z.string().optional(),
  problem: z.string().optional(),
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
