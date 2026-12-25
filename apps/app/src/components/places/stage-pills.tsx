/** The stages as filters, each with how many stand there (CR-204); together they are everybody. */
import { FilterPill, FilterPillRow } from "@ce/ui";
import { everyone } from "./stages.ts";

export interface StagePillsProps<Stage extends string> {
  label: string;
  all: string;
  stages: readonly Stage[];
  nameOf: (stage: Stage) => string;
  counts: Readonly<Record<Stage, number>> | undefined;
  chosen: Stage | undefined;
  onChoose: (stage: Stage | undefined) => void;
}

export function StagePills<Stage extends string>(props: StagePillsProps<Stage>) {
  const { stages, counts, chosen, nameOf, onChoose } = props;
  return (
    <FilterPillRow aria-label={props.label}>
      <FilterPill
        pressed={chosen === undefined}
        count={counts === undefined ? undefined : everyone(counts)}
        onClick={() => {
          onChoose(undefined);
        }}
      >
        {props.all}
      </FilterPill>
      {stages.map((stage) => (
        <FilterPill
          key={stage}
          pressed={stage === chosen}
          count={counts?.[stage]}
          onClick={() => {
            onChoose(stage);
          }}
        >
          {nameOf(stage)}
        </FilterPill>
      ))}
    </FilterPillRow>
  );
}
