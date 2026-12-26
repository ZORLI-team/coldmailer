/**
 * `/schedule` (CR-206): when each person's emails go. A chart says how many
 * are to go each day; under it a timeline has a row for each person with
 * the emails that left and those to come, and on a phone the same emails
 * stand in a list by day. The days and the campaign are in the address.
 */
import { PEOPLE_PAGE_SIZE } from "@ce/core/constants";
import { APP_ROUTES } from "@ce/core/app-routes";
import { DAYS_PER_WEEK } from "@ce/core/time";
import { Button, EmptyState, Loading, Notice } from "@ce/ui";
import { ColumnChart } from "@ce/ui/views";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { ListPage, ListToolbar } from "../../components/layout/list-page.tsx";
import { PageHeader } from "../../components/layout/page-header.tsx";
import { useViewport } from "../../components/layout/viewport.ts";
import { OwnTimeNote } from "../../components/time-zone/own-time.tsx";
import { ApiProblem } from "../../components/problem/api-problem.tsx";
import { formatCount } from "../../lib/format.ts";
import { useScheduleStyles } from "../../styles/screens/schedule.ts";
import { Agenda } from "./components/agenda.tsx";
import { daysShown, inView, loadOf, placed, type ShownDay } from "./components/days.ts";
import { sdw } from "./components/messages.ts";
import { PeopleTimeline, type PlacedPerson } from "./components/people-timeline.tsx";
import { parseScheduleSearch, type ScheduleSearch } from "./components/search-params.ts";
import { CampaignFilter, DayMoves, Legend } from "./components/toolbar.tsx";
import { useSchedule, type Schedule } from "./queries.ts";

export const Route = createFileRoute("/schedule/")({
  validateSearch: parseScheduleSearch,
  component: ScheduleScreen,
});

function Load({ days, people }: { days: readonly ShownDay[]; people: readonly PlacedPerson[] }) {
  const load = loadOf(people.map((each) => each.emails));
  // Every other day is named where the names would run into each other.
  const apart = useViewport() === "phone" && days.length > DAYS_PER_WEEK ? 2 : 1;
  return (
    <ColumnChart
      className="ce-schedule__load"
      label={sdw("schedule.chart")}
      columnsLabel={sdw("schedule.chart.day")}
      series={[
        { name: sdw("schedule.chart.first"), tone: "strong" },
        { name: sdw("schedule.chart.followUp"), tone: "medium" },
      ]}
      columns={days.map((day, at) => ({
        key: day.key,
        label: `${day.weekday} ${day.label}`,
        tick: at % apart === 0 ? day.weekday : undefined,
        values: [load[at]?.first ?? 0, load[at]?.followUps ?? 0],
      }))}
      format={formatCount}
    />
  );
}

function People({ days, people }: { days: readonly ShownDay[]; people: readonly PlacedPerson[] }) {
  const phone = useViewport() === "phone";
  const [limit, setLimit] = useState<number>(PEOPLE_PAGE_SIZE);
  const shown = people.slice(0, limit);
  return (
    <>
      {phone ? (
        <Agenda days={days} people={shown} />
      ) : (
        <PeopleTimeline days={days} people={shown} />
      )}
      {shown.length === people.length ? null : (
        <div className="ce-schedule__more">
          <Button
            onClick={() => {
              setLimit(limit + PEOPLE_PAGE_SIZE);
            }}
          >
            {sdw("schedule.more")}
          </Button>
          <span className="ui-small">
            {sdw("schedule.shown", {
              shown: formatCount(shown.length),
              total: formatCount(people.length),
            })}
          </span>
        </div>
      )}
    </>
  );
}

function Shown({ schedule, search }: { schedule: Schedule; search: ScheduleSearch }) {
  const navigate = useNavigate();
  const onChange = (next: ScheduleSearch) =>
    void navigate({ to: APP_ROUTES.schedule, search: next });
  const now = Date.now();
  const days = daysShown(search.week ?? 0, now);
  const first = days[0]?.start ?? now;
  const people = schedule.items
    .filter((each) => search.campaign === undefined || each.campaignId === search.campaign)
    .map((person): PlacedPerson => ({ person, emails: placed(person, first, now) }))
    .filter((each) => inView(each.emails));
  return (
    <>
      {schedule.paused ? (
        <Notice tone="caution" title={sdw("schedule.paused")}>
          {sdw("schedule.pausedText")}
        </Notice>
      ) : null}
      <ListToolbar>
        <DayMoves search={search} onChange={onChange} />
        <CampaignFilter search={search} onChange={onChange} people={schedule.items} />
        <Legend />
      </ListToolbar>
      {people.length === 0 ? (
        <EmptyState title={sdw("schedule.quietTitle")} text={sdw("schedule.quietText")} />
      ) : (
        <>
          <Load days={days} people={people} />
          <People days={days} people={people} />
        </>
      )}
      {schedule.complete ? null : <p className="ui-small">{sdw("schedule.incomplete")}</p>}
    </>
  );
}

function ScheduleScreen() {
  useScheduleStyles();
  const search = Route.useSearch();
  const schedule = useSchedule();
  let body;
  if (schedule.isPending) body = <Loading shape="list" label={sdw("schedule.loading")} />;
  else if (schedule.isLoadingError) body = <ApiProblem area="campaigns" error={schedule.error} />;
  else if (schedule.data.items.length === 0)
    body = (
      <EmptyState
        title={sdw("schedule.emptyTitle")}
        text={sdw("schedule.emptyText")}
        action={
          <Button asChild variant="primary">
            <Link to={APP_ROUTES.review}>{sdw("schedule.emptyAction")}</Link>
          </Button>
        }
      />
    );
  else body = <Shown schedule={schedule.data} search={search} />;
  return (
    <ListPage className="ce-schedule">
      <PageHeader
        title={sdw("schedule.title")}
        text={
          <>
            {sdw("schedule.text")} <OwnTimeNote />
          </>
        }
      />
      {body}
    </ListPage>
  );
}
