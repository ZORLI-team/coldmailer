/** What the checklist did (CR-241): how near each running campaign is, and the newest automatic approvals. */
import { APP_ROUTES } from "@ce/core/app-routes";
import { Button } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { useAges } from "../../../../lib/ages.ts";
import { SettingsRow } from "../../components/settings-row.tsx";
import type { AutoApproval } from "../queries.ts";
import { auw } from "./messages.ts";

export function CampaignProgress({ saved: { campaigns, readFirst } }: { saved: AutoApproval }) {
  return (
    <section className="ce-app-settings" aria-label={auw("auto.campaigns.heading")}>
      <h2 className="ui-title">{auw("auto.campaigns.heading")}</h2>
      {campaigns.length === 0 ? (
        <p className="ui-body">{auw("auto.campaigns.none")}</p>
      ) : (
        <ul className="ce-app-settings__list">
          {campaigns.map(({ campaignId, name, read }) => (
            <SettingsRow
              key={campaignId}
              title={name}
              text={auw(read >= readFirst ? "auto.campaigns.ready" : "auto.campaigns.reading", {
                read,
                total: readFirst,
              })}
              action={null}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

export interface NewestApprovalsProps {
  saved: AutoApproval;
  busy: boolean;
  onTakeBack: () => void;
}

export function NewestApprovals({ saved, busy, onTakeBack }: NewestApprovalsProps) {
  const { moment } = useAges();
  const { newest, unsent } = saved;
  return (
    <section className="ce-app-settings" aria-label={auw("auto.newest.heading")}>
      <h2 className="ui-title">{auw("auto.newest.heading")}</h2>
      {newest.length === 0 ? (
        <p className="ui-body">{auw("auto.newest.none")}</p>
      ) : (
        <ul className="ce-app-settings__list">
          {newest.map(({ contactId, runId, contactName, companyName, approvedAt, waiting }) => {
            const name = contactName === null ? companyName : `${contactName}, ${companyName}`;
            return (
              <SettingsRow
                key={`${contactId}:${runId}`}
                title={name}
                text={auw(waiting ? "auto.newest.waiting" : "auto.newest.gone", {
                  when: moment(approvedAt),
                })}
                action={
                  <Button asChild>
                    <Link
                      to={APP_ROUTES.review}
                      search={{ contact: contactId, run: runId }}
                      aria-label={auw("auto.newest.openOne", { name })}
                    >
                      {auw("auto.newest.open")}
                    </Link>
                  </Button>
                }
              />
            );
          })}
        </ul>
      )}
      {unsent === 0 || saved.takingBack ? null : (
        <>
          <p className="ui-small">{auw("auto.takeBackText")}</p>
          <div className="ce-app-form__actions">
            <Button busy={busy} onClick={onTakeBack}>
              {auw("auto.takeBack", { count: unsent })}
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
