/**
 * Where a campaign's contacts are (CR-153): how many wait for their first
 * email, how many each email reached last, and how many are paused, finished
 * or stopped, counted from the contacts listed in its Contacts tab.
 */
import { formatCount } from "../../../lib/format.ts";
import { useCampaignEnrolments, type Campaign } from "../queries.ts";
import { lw } from "./messages.ts";

type Contacts = NonNullable<ReturnType<typeof useCampaignEnrolments>["data"]>["items"];

/** The rows with someone in them, in the order a contact goes through them. */
export function whereContactsAre(contacts: Contacts): { label: string; count: number }[] {
  const count = (test: (each: Contacts[number]) => boolean) => contacts.filter(test).length;
  const active = contacts.filter((each) => each.status === "active");
  const steps = [...new Set(active.map((each) => each.stepsSent))].sort((a, b) => a - b);
  return [
    ...steps.map((sent) => ({
      label: sent === 0 ? lw("where.first") : lw("where.step", { step: sent }),
      count: active.filter((each) => each.stepsSent === sent).length,
    })),
    { label: lw("where.paused"), count: count((each) => each.status === "paused") },
    { label: lw("where.completed"), count: count((each) => each.status === "completed") },
    { label: lw("where.stopped"), count: count((each) => each.status === "stopped") },
  ].filter((row) => row.count > 0);
}

export function CampaignWhere({ campaign }: { campaign: Campaign }) {
  const enrolments = useCampaignEnrolments(campaign.id);
  if (!enrolments.isSuccess || enrolments.data.items.length === 0) return null;
  const { items, next } = enrolments.data;
  return (
    <section className="ce-campaign-progress" aria-labelledby="campaign-where">
      <h2 id="campaign-where" className="ui-heading">
        {lw("where.heading")}
      </h2>
      <dl className="ce-campaign-where">
        {whereContactsAre(items).map((row) => (
          <div key={row.label}>
            <dt>{row.label}</dt>
            <dd>{formatCount(row.count)}</dd>
          </div>
        ))}
      </dl>
      {next === null ? null : (
        <p className="ui-small ce-campaign-progress__note">
          {lw("where.newest", { count: formatCount(items.length) })}
        </p>
      )}
    </section>
  );
}
