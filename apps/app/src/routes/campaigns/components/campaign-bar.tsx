/** Pausing, resuming and archiving the ticked campaigns (CR-237), each as on its own screen. */
import { useApiClient } from "@ce/client";
import { bulkAction, BulkBar } from "../../../components/bulk/bulk-bar.tsx";
import type { Selection } from "../../../lib/selection.ts";
import { CAMPAIGN_CHANGED, type CampaignSummary } from "../queries.ts";
import { lw } from "./messages.ts";

export function CampaignBar({ selection }: { selection: Selection<CampaignSummary> }) {
  const client = useApiClient();
  return (
    <BulkBar
      selection={selection}
      nameOf={({ name }) => name}
      area="campaigns"
      refresh={CAMPAIGN_CHANGED}
      actions={[
        bulkAction<CampaignSummary>({
          label: lw("bulk.pause"),
          fits: ({ status }) => status === "active",
          run: ({ id }) => client.call("pauseCampaign", { path: { id } }),
          done: (count) => lw("bulk.paused", { count }),
        }),
        bulkAction<CampaignSummary>({
          label: lw("bulk.resume"),
          fits: ({ status }) => status === "paused",
          run: ({ id }) => client.call("resumeCampaign", { path: { id } }),
          done: (count) => lw("bulk.resumed", { count }),
        }),
        bulkAction<CampaignSummary>({
          label: lw("bulk.archive"),
          confirm: (count) => ({
            title: lw("bulk.archiveTitle", { count }),
            text: lw("bulk.archiveText"),
          }),
          run: ({ id }) => client.call("archiveCampaign", { path: { id } }),
          done: (count) => lw("bulk.archived", { count }),
        }),
      ]}
    />
  );
}
