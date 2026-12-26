/**
 * When the persona was edited after the campaign was made (CR-123, FLOW-5):
 * the campaign keeps writing for the version it was made with, so it says
 * so, and offers to move to the persona's current version. Moving changes
 * who new research looks for and what new first emails say; emails already
 * written keep theirs. An archived campaign keeps what it was (T-080).
 */
import { CAMPAIGNS_LAUNCH } from "@ce/core/permissions";
import { Button, Notice, toast } from "@ce/ui";
import { useHolds } from "../../../lib/access.ts";
import { fillMessage } from "../../../messages/fill.ts";
import { lw } from "./messages.ts";
import { usePersona } from "../../personas/queries.ts";
import { useCampaignChanges, type Campaign } from "../queries.ts";
import words from "./persona-version.json";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";

export function PersonaVersionNotice({ campaign }: { campaign: Campaign }) {
  // Its own save, so its problem never shows under the sending rules (CR-226).
  const { update } = useCampaignChanges();
  const may = useHolds(CAMPAIGNS_LAUNCH) !== false;
  const persona = usePersona(campaign.persona.id, undefined, campaign.status !== "archived");
  const current = persona.data?.version;
  if (campaign.status === "archived" || current === undefined) return null;
  if (current <= campaign.persona.version) return null;
  const values = {
    persona: campaign.persona.name ?? lw("campaigns.unnamed"),
    version: campaign.persona.version,
    current,
  };
  return (
    <Notice tone="caution" title={fillMessage(words.title, values)}>
      <p className="ui-body">{fillMessage(words.text, values)}</p>
      {may ? (
        <div>
          <Button
            busy={update.isPending}
            disabled={update.isPending}
            onClick={() => {
              update.mutate(
                { path: { id: campaign.id }, body: { personaVersion: current } },
                { onSuccess: () => toast(fillMessage(words.done, values)) },
              );
            }}
          >
            {fillMessage(words.update, values)}
          </Button>
        </div>
      ) : null}
      <ApiProblem area="campaigns" error={update.error} />
    </Notice>
  );
}
