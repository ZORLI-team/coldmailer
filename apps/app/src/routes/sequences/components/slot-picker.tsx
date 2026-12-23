/**
 * "Add a slot" (CR-123, UI-13): a menu of the slots a template may use, the
 * contact's facts, the lines AI writes from evidence, and the company's and
 * the mailbox's merge tags (CR-164), so nobody has to know the brace syntax. Picking one adds it to the end of the field.
 */
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Icon,
} from "@ce/ui";
import { TagGroups } from "../../../components/merge-tags/tag-items.tsx";
import { sqw } from "./messages.ts";
import { AI_SLOTS, DATA_SLOTS, slotToken } from "./slots.ts";
import { slotWords } from "./slot-text.tsx";

export interface SlotPickerProps {
  /** Which field it adds to, for its accessible name: "the subject". */
  field: string;
  onPick: (token: string) => void;
}

export function SlotPicker({ field, onPick }: SlotPickerProps) {
  const group = (kind: "data" | "ai", names: readonly string[]) =>
    names.map((name) => (
      <DropdownMenuItem
        key={name}
        onSelect={() => {
          onPick(slotToken({ kind, name }));
        }}
      >
        {slotWords({ kind, name })}
      </DropdownMenuItem>
    ));
  return (
    <div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="quiet" aria-label={sqw("sequences.slot.addTo", { field })}>
            <Icon name="add" />
            {sqw("sequences.slot.add")}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuGroup>
            <DropdownMenuLabel>{sqw("sequences.slot.contact")}</DropdownMenuLabel>
            {group("data", DATA_SLOTS)}
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuLabel>{sqw("sequences.slot.byAi")}</DropdownMenuLabel>
            {group("ai", AI_SLOTS)}
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <TagGroups onPick={onPick} />
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
