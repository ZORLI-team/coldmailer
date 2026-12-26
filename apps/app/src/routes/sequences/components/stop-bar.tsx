/** Stopping the ticked contacts of a sequence or a campaign (CR-237), each as its own Stop does. */
import { useApiClient } from "@ce/client";
import { bulkAction, BulkBar } from "../../../components/bulk/bulk-bar.tsx";
import type { Selection } from "../../../lib/selection.ts";
import type { Enrolment } from "../queries.ts";
import { sqw } from "./messages.ts";

/** Still being emailed, or about to be again. */
export const isLive = ({ status }: Enrolment) => status === "active" || status === "paused";

export const nameOf = ({ name, email }: Enrolment) => name ?? email;

export function StopBar({ selection }: { selection: Selection<Enrolment> }) {
  const client = useApiClient();
  return (
    <BulkBar
      selection={selection}
      nameOf={nameOf}
      area="sequences"
      refresh={[
        "listEnrollments",
        "listCampaignEnrollments",
        "countCampaignEnrollments",
        "listPeople",
        "countPlaces",
      ]}
      actions={[
        bulkAction<Enrolment>({
          label: sqw("sequences.enrolments.stop"),
          confirm: (count) => ({
            title: sqw("sequences.enrolments.stopManyTitle", { count }),
            text: sqw("sequences.enrolments.stopText"),
          }),
          run: ({ id }) => client.call("stopEnrollment", { path: { id } }),
          done: (count) => sqw("sequences.enrolments.stoppedMany", { count }),
        }),
      ]}
    />
  );
}
