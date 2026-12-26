/** Above the review list (CR-185): first emails that may be approved together, and a group being read. */
import { EMAIL_GROUP_SAMPLE } from "@ce/core/constants";
import { DRAFTS_APPROVE } from "@ce/core/permissions";
import { APP_ROUTES } from "@ce/core/app-routes";
import { Button } from "@ce/ui";
import { Link, useNavigate } from "@tanstack/react-router";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { useHolds } from "../../../../lib/access.ts";
import { useEmailGroups, useGroupChanges, type EmailGroups } from "../../queries.ts";
import { rw } from "../messages.ts";

type Possible = EmailGroups["possible"][number];
type Summary = EmailGroups["groups"][number];

function Offer({ offer: { campaignId, campaignName, writtenWith, emails } }: { offer: Possible }) {
  const { start } = useGroupChanges();
  const navigate = useNavigate();
  return (
    <div className="ce-review__group">
      <h2 className="ui-label">{rw("group.offer", { count: emails, campaign: campaignName })}</h2>
      <p className="ce-review__muted ui-small">
        {emails > EMAIL_GROUP_SAMPLE
          ? rw("group.offerText", { sample: EMAIL_GROUP_SAMPLE })
          : rw("group.offerAll")}
      </p>
      <ApiProblem area="review" error={start.error} />
      <Button
        busy={start.isPending}
        onClick={() => {
          start.mutate(
            { body: { campaignId, writtenWith } },
            {
              onSuccess: ({ id }) => {
                void navigate({ to: APP_ROUTES.review, search: { group: id } });
              },
            },
          );
        }}
      >
        {rw("group.start")}
      </Button>
    </div>
  );
}

function BeingRead({ group: { id, campaignName, emails } }: { group: Summary }) {
  return (
    <div className="ce-review__group">
      <h2 className="ui-label">{rw("group.going", { count: emails, campaign: campaignName })}</h2>
      <Button asChild>
        <Link to={APP_ROUTES.review} search={{ group: id }}>
          {rw("group.open")}
        </Link>
      </Button>
    </div>
  );
}

function Earlier({ groups }: { groups: readonly Summary[] }) {
  if (groups.length === 0) return null;
  return (
    <details className="ce-review__note ui-small">
      <summary>{rw("group.earlier")}</summary>
      <ul>
        {groups.map(({ id, campaignName, emails, status }) => (
          <li key={id}>
            <Link to={APP_ROUTES.review} search={{ group: id }}>
              {rw("group.earlierOne", { count: emails, campaign: campaignName })}
            </Link>
            {`: ${rw(`group.status.${status}`)}`}
          </li>
        ))}
      </ul>
    </details>
  );
}

/** Nothing while it loads or when it fails: the list below has every email. */
export function GroupOffers() {
  const mayApprove = useHolds(DRAFTS_APPROVE) === true;
  const { data } = useEmailGroups();
  if (!mayApprove || data === undefined) return null;
  const reading = data.groups.filter(({ status }) => status === "reading");
  // The emails of a group that is being read are possible ones too: they still wait.
  const offers = data.possible.filter(
    (offer) =>
      !reading.some(
        ({ campaignId, writtenWith }) =>
          campaignId === offer.campaignId && writtenWith === offer.writtenWith,
      ),
  );
  return (
    <>
      {reading.map((group) => (
        <BeingRead key={group.id} group={group} />
      ))}
      {offers.map((offer) => (
        <Offer key={`${offer.campaignId}:${offer.writtenWith}`} offer={offer} />
      ))}
      <Earlier groups={data.groups.filter(({ status }) => status !== "reading")} />
    </>
  );
}
