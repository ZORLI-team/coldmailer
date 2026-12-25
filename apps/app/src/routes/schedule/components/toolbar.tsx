/** What the schedule shows (CR-206): earlier and later days, one campaign, and what the marks mean. */
import { Button, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ce/ui";
import { TimelineMarkShape } from "@ce/ui/views";
import { STATE } from "./days.ts";
import { sdw } from "./messages.ts";
import type { ScheduleSearch } from "./search-params.ts";
import type { ScheduledPerson } from "../queries.ts";

const EVERY = "every";
const STATES = ["sent", "due", "planned", "held"] as const;

interface ToolbarProps {
  search: ScheduleSearch;
  onChange: (search: ScheduleSearch) => void;
}

export function DayMoves({ search, onChange }: ToolbarProps) {
  const week = search.week ?? 0;
  const go = (to: number) => () => {
    onChange({ ...search, week: to === 0 ? undefined : to });
  };
  return (
    <div role="group" aria-label={sdw("schedule.moves")} className="ce-schedule__moves">
      <Button onClick={go(week - 1)}>{sdw("schedule.earlier")}</Button>
      <Button disabled={week === 0} onClick={go(0)}>
        {sdw("schedule.today")}
      </Button>
      <Button onClick={go(week + 1)}>{sdw("schedule.later")}</Button>
    </div>
  );
}

export function CampaignFilter({
  search,
  onChange,
  people,
}: ToolbarProps & { people: readonly ScheduledPerson[] }) {
  const campaigns = new Map(
    people.flatMap(({ campaignId, campaignName }) =>
      campaignId === null ? [] : [[campaignId, campaignName ?? campaignId] as const],
    ),
  );
  if (campaigns.size < 2 && search.campaign === undefined) return null;
  return (
    <Select
      value={search.campaign ?? EVERY}
      onValueChange={(campaign) => {
        onChange({ ...search, campaign: campaign === EVERY ? undefined : campaign });
      }}
    >
      <SelectTrigger aria-label={sdw("schedule.campaign")} className="ce-schedule__campaign">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={EVERY}>{sdw("schedule.everyCampaign")}</SelectItem>
        {[...campaigns].map(([id, name]) => (
          <SelectItem key={id} value={id}>
            {name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function Legend() {
  return (
    <ul className="ce-schedule__legend" aria-label={sdw("schedule.legend")}>
      {STATES.map((state) => (
        <li key={state}>
          <TimelineMarkShape state={STATE[state]} text="1" />
          {sdw(`schedule.state.${state}`)}
        </li>
      ))}
    </ul>
  );
}
