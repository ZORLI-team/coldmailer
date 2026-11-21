/**
 * `/campaigns/new` (F-042; T-053): a new campaign, saved as a draft; then
 * its own screen opens, with its launch checks.
 */
import { toast } from "@ce/ui";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { t } from "../../../messages/index.ts";
import "../../sequences/components/sequences.css";
import { CampaignForm } from "../components/campaign-form.tsx";
import { Problem } from "../components/problem.tsx";
import { useCampaignChanges, useCampaignParts } from "../queries.ts";

export const Route = createFileRoute("/campaigns/new/")({
  component: NewCampaignScreen,
});

function NewCampaignScreen() {
  const parts = useCampaignParts();
  const changes = useCampaignChanges();
  const navigate = useNavigate();
  const personas = (parts.personas.data?.items ?? []).map((each) => ({
    id: each.id,
    name: each.name,
  }));
  const sequences = (parts.sequences.data?.items ?? []).map((each) => ({
    id: each.id,
    name: each.name,
  }));
  const mailboxes = (parts.mailboxes.data?.items ?? [])
    .filter((each) => each.status === "connected")
    .map((each) => ({ id: each.id, name: each.address }));
  return (
    <div className="ce-app-page ce-sequence">
      <Link to="/campaigns" className="ui-small">
        {t("campaigns.back")}
      </Link>
      <div className="ce-sequence__title">
        <h1 className="ui-display">{t("campaigns.newTitle")}</h1>
        <p className="ui-body">{t("campaigns.newText")}</p>
      </div>
      <Problem error={changes.create.error} />
      <CampaignForm
        personas={personas}
        sequences={sequences}
        mailboxes={mailboxes}
        saving={changes.create.isPending}
        onSave={(input) => {
          changes.create.mutate(
            { body: input },
            {
              onSuccess: (campaign) => {
                toast(t("campaigns.created", { name: campaign.name }));
                void navigate({ to: "/campaigns/$id", params: { id: campaign.id } });
              },
            },
          );
        }}
      />
    </div>
  );
}
