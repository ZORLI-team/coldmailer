/**
 * A company's timeline (CR-131), on the company page: who said what to
 * whom, newest first, across every conversation the viewer may read:
 * emails (subject and the start of the text), what we told them, kept or
 * dismissed, notes and their versions, who introduced or reports to whom,
 * and attributes set; and (CR-133) what someone removed, each attribute
 * change with the value before, and what was cleared; and meetings booked
 * or cancelled (CR-158). Each entry says what
 * kind it is in words, who did it ("by you" for the viewer) and, when it
 * came from a conversation, links to it. "Show older" adds the next page.
 */
import {
  ActivityItem,
  ActivityLog,
  Button,
  EmptyState,
  type IconName,
  Loading,
  StatusChip,
  TextLink,
} from "@ce/ui";
import { useSaaSAuth } from "@buildbase/sdk/react";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { APP_ROUTES } from "@ce/core/app-routes";
import { formatMoment } from "../../lib/format.ts";
import { ApiProblem } from "../problem/api-problem.tsx";
import { aw, type AccountWord } from "./messages.ts";
import { meetingText } from "./meeting-entry.ts";
import { useTimeline, type TimelineEntry } from "./queries.ts";

interface Shown {
  readonly kind: AccountWord;
  readonly icon: IconName;
  readonly text: string;
  readonly snippet?: string | null | undefined;
  readonly how?: AccountWord | undefined;
}

function fromSystem(entry: TimelineEntry): AccountWord {
  return entry.by === "system" ? "account.timeline.fromMail" : "account.timeline.byPerson";
}

/** What an entry says, its kind in words and its icon. */
export function shownOf(entry: TimelineEntry): Shown {
  switch (entry.type) {
    case "message":
      return {
        kind: "account.timeline.type.message",
        icon: entry.direction === "outbound" ? "campaigns" : "inbox",
        text:
          entry.direction === "outbound"
            ? aw("account.timeline.sent", { to: entry.to.join(", "), subject: entry.subject })
            : aw("account.timeline.received", { from: entry.from, subject: entry.subject }),
        snippet: entry.snippet,
      };
    case "commitment_made":
      return {
        kind: "account.timeline.type.commitment",
        icon: "evidence",
        text:
          entry.to === null
            ? aw("account.timeline.madeNobody", { text: entry.text })
            : aw("account.timeline.made", { to: entry.to, text: entry.text }),
        how: fromSystem(entry),
      };
    case "commitment_removed":
      return {
        kind: "account.timeline.type.commitment",
        icon: "close",
        text:
          entry.to === null
            ? aw("account.timeline.removedNobody", { text: entry.text })
            : aw("account.timeline.removed", { to: entry.to, text: entry.text }),
        how: "account.timeline.byPerson",
      };
    case "commitment_kept":
    case "commitment_dismissed":
      return {
        kind: "account.timeline.type.commitment",
        icon: entry.type === "commitment_kept" ? "done" : "close",
        text: aw(
          entry.type === "commitment_kept" ? "account.timeline.kept" : "account.timeline.dismissed",
          { text: entry.text },
        ),
        how: "account.timeline.byPerson",
      };
    case "note_added":
    case "note_edited":
      return {
        kind: "account.timeline.type.note",
        icon: "draft",
        text:
          entry.type === "note_added"
            ? aw("account.timeline.noteAdded", { text: entry.text })
            : aw("account.timeline.noteEdited", { version: entry.version, text: entry.text }),
        how: "account.timeline.byPerson",
      };
    case "note_removed":
      return {
        kind: "account.timeline.type.note",
        icon: "close",
        text: aw("account.timeline.noteRemoved", { version: entry.version, text: entry.text }),
        how: "account.timeline.byPerson",
      };
    case "relationship_removed":
      return {
        kind: "account.timeline.type.people",
        icon: "close",
        text: aw(
          entry.kind === "introduced_by"
            ? "account.timeline.introducedByRemoved"
            : "account.timeline.reportsToRemoved",
          { person: entry.person, related: entry.related },
        ),
        how: "account.timeline.byPerson",
      };
    case "introduction_removed":
      return {
        kind: "account.timeline.type.people",
        icon: "close",
        text: aw("account.timeline.introductionRemoved", {
          introducedBy: entry.introducedBy,
          name: entry.name,
        }),
        how: "account.timeline.byPerson",
      };
    case "relationship_added":
      return {
        kind: "account.timeline.type.people",
        icon: "personas",
        text: aw(
          entry.kind === "introduced_by"
            ? "account.timeline.introducedBy"
            : "account.timeline.reportsTo",
          { person: entry.person, related: entry.related },
        ),
        how: fromSystem(entry),
      };
    case "introduction_added":
      return {
        kind: "account.timeline.type.people",
        icon: "personas",
        text: aw("account.timeline.introduction", {
          introducedBy: entry.introducedBy,
          name: entry.name,
        }),
        how: "account.timeline.fromMail",
      };
    case "meeting_booked":
    case "meeting_cancelled":
      return {
        kind: "account.timeline.type.meeting",
        icon: entry.type === "meeting_booked" ? "done" : "close",
        text: meetingText(entry),
        how:
          entry.provider === "calcom" ? "account.timeline.inCalcom" : "account.timeline.inCalendly",
      };
    case "attribute_set":
      return {
        kind: "account.timeline.type.attribute",
        icon: "information",
        text:
          entry.previous === null
            ? aw("account.timeline.attribute", {
                title: entry.attribute.title,
                value: entry.value,
                on: entry.on,
              })
            : aw("account.timeline.attributeChanged", {
                title: entry.attribute.title,
                value: entry.value,
                previous: entry.previous,
                on: entry.on,
              }),
        how: "account.timeline.byPerson",
      };
    case "attribute_cleared":
      return {
        kind: "account.timeline.type.attribute",
        icon: "close",
        text: aw("account.timeline.attributeCleared", {
          title: entry.attribute.title,
          previous: entry.previous,
          on: entry.on,
        }),
        how: "account.timeline.byPerson",
      };
  }
}

function Entry({ entry, me }: { entry: TimelineEntry; me: string | null }) {
  const shown = shownOf(entry);
  const how =
    shown.how === "account.timeline.byPerson" && me !== null && entry.by === me
      ? "account.timeline.byYou"
      : shown.how;
  return (
    <ActivityItem
      actor="person"
      icon={shown.icon}
      className="ce-account__entry"
      text={
        <span className="ce-account__entry-text">
          <span className="ce-account__line">
            <StatusChip tone="neutral" quiet>
              {aw(shown.kind)}
            </StatusChip>
            <span>{shown.text}</span>
          </span>
          {shown.snippet == null ? null : (
            <span className="ui-small ce-account__meta">{shown.snippet}</span>
          )}
        </span>
      }
      meta={
        <span className="ce-account__entry-meta">
          <span>
            {[formatMoment(entry.at), how === undefined ? null : aw(how)]
              .filter((part) => part !== null)
              .join(" · ")}
          </span>
          {entry.threadId === null ? null : (
            <TextLink asChild>
              <Link to={APP_ROUTES.inbox} search={{ thread: entry.threadId }}>
                {aw("account.timeline.open")}
              </Link>
            </TextLink>
          )}
        </span>
      }
    />
  );
}

function Page({
  companyId,
  cursor,
  last,
  onOlder,
}: {
  companyId: string;
  cursor: string | undefined;
  last: boolean;
  onOlder: (next: string) => void;
}) {
  const page = useTimeline(companyId, cursor);
  const me = useSaaSAuth().user?.id ?? null;
  if (page.isPending) return <Loading shape="list" label={aw("account.timeline.loading")} />;
  if (page.isLoadingError) return <ApiProblem area="companies" error={page.error} />;
  if (cursor === undefined && page.data.items.length === 0)
    return (
      <EmptyState
        title={aw("account.timeline.emptyTitle")}
        text={aw("account.timeline.emptyText")}
      />
    );
  const next = page.data.nextCursor;
  return (
    <>
      <ActivityLog className="ce-account__timeline">
        {page.data.items.map((entry) => (
          <Entry key={entry.key} entry={entry} me={me} />
        ))}
      </ActivityLog>
      {last && next !== null ? (
        <Button
          onClick={() => {
            onOlder(next);
          }}
        >
          {aw("account.timeline.older")}
        </Button>
      ) : null}
    </>
  );
}

export function Timeline({ companyId }: { companyId: string }) {
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined]);
  return (
    <section className="ce-account ce-account__section" aria-labelledby="account-timeline">
      <h2 id="account-timeline" className="ui-heading">
        {aw("account.timeline.title")}
      </h2>
      <p className="ui-small ce-account__meta">{aw("account.timeline.text")}</p>
      {cursors.map((cursor, at) => (
        <Page
          key={cursor ?? "newest"}
          companyId={companyId}
          cursor={cursor}
          last={at === cursors.length - 1}
          onOlder={(next) => {
            setCursors((current) => [...current, next]);
          }}
        />
      ))}
    </section>
  );
}
