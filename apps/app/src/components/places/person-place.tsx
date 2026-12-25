/** Where a person stands (CR-204): the stage as a chip, and why under it. */
import { StatusChip, TableStack } from "@ce/ui";
import { whyPerson, type PersonPlace } from "./reasons.ts";
import { PERSON_TONE, personStage } from "./stages.ts";

export function PersonPlaceLine({
  person,
  waitingLine,
}: {
  person: PersonPlace;
  /** What a due email waits for (`useWaitingLine`). */
  waitingLine?: ((enrollmentId: string) => string | undefined) | undefined;
}) {
  const tone = person.needsALook ? "caution" : PERSON_TONE[person.stage];
  return (
    <TableStack
      primary={<StatusChip tone={tone}>{personStage(person.stage)}</StatusChip>}
      secondary={whyPerson(person, waitingLine) ?? undefined}
    />
  );
}
