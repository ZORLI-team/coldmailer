import { StatusChip } from "../../components/status-chip.tsx";
import { TextLink } from "../../components/text-link.tsx";
import {
  BarList,
  Board,
  BoardCard,
  BoardColumn,
  ChartSwatch,
  ColumnChart,
  ShareBar,
  Timeline,
  type ChartTone,
} from "../../views/index.ts";
import { GallerySection, type SectionProps } from "./section.tsx";

const count = (value: number) => String(value);

const DAYS = [
  { weekday: "Mon", label: "4 May" },
  { weekday: "Tue", label: "5 May", today: true },
  { weekday: "Wed", label: "6 May" },
  { weekday: "Thu", label: "7 May" },
  { weekday: "Fri", label: "8 May" },
  { weekday: "Sat", label: "9 May", weekend: true },
].map((day) => ({ ...day, key: day.label }));

const REPLIES: readonly (readonly [number, number])[] = [
  [2, 5],
  [1, 3],
  [4, 6],
  [0, 2],
  [3, 4],
  [0, 0],
];

const STAGES: readonly { name: string; count: number; tone: ChartTone }[] = [
  { name: "In review", count: 12, tone: "waiting" },
  { name: "In the queue", count: 30, tone: "strong" },
  { name: "In a sequence", count: 44, tone: "accent" },
  { name: "Paused", count: 6, tone: "caution" },
  { name: "Replied", count: 18, tone: "positive" },
  { name: "Finished", count: 20, tone: "neutral" },
  { name: "Stopped", count: 5, tone: "critical" },
];

export function ViewsSection({ prefix }: SectionProps) {
  return (
    <GallerySection title="Charts, board and timeline">
      <ColumnChart
        label={`Replies each day (${prefix})`}
        columnsLabel="Day"
        series={[
          { name: "Positive replies", tone: "strong" },
          { name: "Other replies", tone: "medium" },
        ]}
        columns={DAYS.map((day, at) => ({
          key: day.key,
          label: day.label,
          tick: day.weekday,
          values: REPLIES[at] ?? [],
        }))}
        format={count}
      />
      <BarList
        label={`From first email to meeting (${prefix})`}
        items={[
          { key: "contacted", name: "Contacted", value: 620, text: "620", tone: "muted" },
          { key: "replied", name: "Replied", value: 96, text: "96 (15.5%)", tone: "medium" },
          { key: "positive", name: "Positive", value: 31, text: "31 (5%)" },
        ]}
      />
      <ShareBar parts={STAGES.map((stage) => ({ ...stage, key: stage.name }))} />
      <p className="ce-ui-gallery__row ui-small">
        {STAGES.map((stage) => (
          <span key={stage.name}>
            <ChartSwatch tone={stage.tone} /> {stage.name} {stage.count}
          </span>
        ))}
      </p>
      <Board aria-label={`Tasks by where they stand (${prefix})`}>
        <BoardColumn title={`Needs you (${prefix})`} tone="waiting" count="1">
          <ul>
            <li>
              <BoardCard
                href="#board"
                title="Research Copperleaf Digital"
                sub="Claude finished it. Approve it, or say what to change."
                chips={<StatusChip tone="waiting">To approve</StatusChip>}
                meta="Research a company, 5 May, 9:42"
                current
              />
            </li>
          </ul>
        </BoardColumn>
        <BoardColumn title={`Done (${prefix})`} tone="positive" count="0">
          <p className="ui-small">Nothing is done yet.</p>
        </BoardColumn>
      </Board>
      <Timeline
        label={`Each person's emails, day by day (${prefix})`}
        rowsLabel="Person"
        todayLabel="Today"
        days={DAYS}
        groups={[
          {
            key: "studios",
            name: "Studios in Texas",
            rows: [
              {
                key: "tom",
                name: <TextLink href="#timeline">Tom Becker</TextLink>,
                detail: "Email 2 about 5 May, 14:10",
                marks: [
                  { day: 0, state: "done", text: "1", label: "Email 1, sent 4 May, 9:42" },
                  { day: 1, state: "next", text: "2", label: "Email 2, about 5 May, 14:10" },
                  { day: 4, state: "later", text: "3", label: "Email 3, from 8 May, 14:10" },
                ],
              },
              {
                key: "lena",
                name: <TextLink href="#timeline">Lena Fischer</TextLink>,
                detail: "Email 1 is held",
                marks: [{ day: 1, state: "held", text: "1", label: "Email 1, held" }],
              },
            ],
          },
        ]}
      />
    </GallerySection>
  );
}
