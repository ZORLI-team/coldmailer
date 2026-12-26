/**
 * Reading a group's sample (CR-185): the emails the product picked, how far
 * the person is, and what they may do next, beside the open email.
 */
import { List, ListRow, Loading, StatusChip, TextLink } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { APP_ROUTES } from "@ce/core/app-routes";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { useEmailGroup, type EmailGroup } from "../../queries.ts";
import { AnglePane } from "../angle-pane.tsx";
import { rw, type ReviewWord } from "../messages.ts";
import { emailSearch, isOpen, type OpenEmail } from "../open-email.ts";
import { useGoOn } from "../use-go-on.ts";
import { nextToRead } from "./approve-in-group.ts";
import { GroupNext } from "./group-next.tsx";

type Email = EmailGroup["sample"][number];

const STATES: Partial<
  Record<Email["state"], { word: ReviewWord; tone: "neutral" | "positive" | "critical" }>
> = {
  waiting: { word: "group.state.waiting", tone: "neutral" },
  approved: { word: "group.state.approved", tone: "positive" },
  rejected: { word: "group.state.rejected", tone: "critical" },
};

const ADDRESS: readonly string[] = ["review.not_enrollable", "sequence.suppressed"];

const whyOf = (why: string | null): string => {
  if (why === "changed") return rw("group.leftWhy.changed");
  return rw(
    why !== null && ADDRESS.includes(why) ? "group.leftWhy.address" : "group.leftWhy.other",
  );
};

function Sample({ group, current }: { group: EmailGroup; current: OpenEmail | undefined }) {
  return (
    <List aria-label={rw("group.label")}>
      {group.sample.map((email) => {
        const state = STATES[email.state];
        return (
          <ListRow
            key={`${email.contactId}:${email.runId}`}
            asChild
            current={isOpen(email, current)}
            title={email.companyName}
            sub={email.contactName ?? ""}
            score={
              state === undefined ? undefined : (
                <StatusChip tone={state.tone}>{rw(state.word)}</StatusChip>
              )
            }
          >
            <Link to={APP_ROUTES.review} search={{ group: group.id, ...emailSearch(email) }} />
          </ListRow>
        );
      })}
    </List>
  );
}

function Left({ group }: { group: EmailGroup }) {
  if (group.left.length === 0) return null;
  return (
    <details className="ce-review__note ui-small">
      <summary>{rw("group.left", { count: group.left.length })}</summary>
      <ul>
        {group.left.map(({ contactId, runId, companyName, why }) => (
          <li key={`${contactId}:${runId}`}>
            <Link to={APP_ROUTES.review} search={emailSearch({ contactId, runId })}>
              {companyName}
            </Link>
            {`: ${whyOf(why)}`}
          </li>
        ))}
      </ul>
    </details>
  );
}

export function GroupReading({ id, open }: { id: string; open: OpenEmail | undefined }) {
  const group = useEmailGroup(id);
  const shown =
    open ??
    (group.data === undefined ? undefined : (nextToRead(group.data) ?? group.data.sample[0]));
  const goOn = useGoOn(shown, [], group.data);
  return (
    <div className="ce-review" data-open={open === undefined ? "false" : "true"}>
      <section className="ce-review__list" aria-label={rw("group.label")}>
        <div className="ce-review__list-head">
          <TextLink asChild standalone size="small">
            <Link to={APP_ROUTES.review}>{rw("group.back")}</Link>
          </TextLink>
          <h1 className="ui-display">
            {group.data === undefined
              ? rw("review.title")
              : rw("group.title", { campaign: group.data.campaignName })}
          </h1>
        </div>
        {group.isPending ? (
          <Loading shape="list" label={rw("group.loading")} />
        ) : group.isLoadingError ? (
          <ApiProblem area="review" error={group.error} />
        ) : (
          <>
            <GroupNext group={group.data} />
            <Sample group={group.data} current={shown} />
            <Left group={group.data} />
          </>
        )}
      </section>
      {shown === undefined ? null : (
        <AnglePane
          key={`${shown.contactId}:${shown.runId ?? ""}`}
          contactId={shown.contactId}
          runId={shown.runId}
          group={group.data}
          goOn={goOn}
        />
      )}
    </div>
  );
}
