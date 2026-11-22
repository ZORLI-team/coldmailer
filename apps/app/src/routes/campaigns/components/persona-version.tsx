/**
 * When the persona was edited after the campaign was made (CR-123, FLOW-5):
 * the campaign keeps writing for the version it was made with, so it says
 * so, and offers to move to the persona's current version. Moving changes
 * who new research looks for and what new first emails say; emails already
 * written keep theirs. An archived campaign keeps what it was (T-080).
 */
import { Button, Notice, toast } from "@ce/ui";
import { useState } from "react";
import { fillMessage } from "../../../messages/fill.ts";
import { t } from "../../../messages/index.ts";
import { usePersona } from "../../personas/queries.ts";
import type { Campaign, CampaignChanges } from "../queries.ts";
import words from "./persona-version.json";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";

export interface PersonaVersionNoticeProps {
  campaign: Campaign;
  update: CampaignChanges["update"];
}

export function PersonaVersionNotice({ campaign, update }: PersonaVersionNoticeProps) {
  const persona = usePersona(campaign.persona.id, undefined, campaign.status !== "archived");
  const [asked, setAsked] = useState(false);
  const current = persona.data?.version;
  if (campaign.status === "archived" || current === undefined) return null;
  if (current <= campaign.persona.version) return null;
  const values = {
    persona: campaign.persona.name ?? t("campaigns.unnamed"),
    version: campaign.persona.version,
    current,
  };
  return (
    <Notice tone="caution" title={fillMessage(words.title, values)}>
      <p className="ui-body">{fillMessage(words.text, values)}</p>
      <div>
        <Button
          disabled={update.isPending}
          onClick={() => {
            setAsked(true);
            update.mutate(
              { path: { id: campaign.id }, body: { personaVersion: current } },
              { onSuccess: () => toast(fillMessage(words.done, values)) },
            );
          }}
        >
          {fillMessage(words.update, values)}
        </Button>
      </div>
      {asked ? <ApiProblem area="campaigns" error={update.error} /> : null}
    </Notice>
  );
}
