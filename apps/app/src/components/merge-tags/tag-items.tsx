/** The company's and the mailbox's tags as groups of a menu (CR-164). */
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
  Icon,
} from "@ce/ui";
import { mgw } from "./messages.ts";
import { useTagNames } from "./queries.ts";
import { tagToken, UNSUBSCRIBE_LINK, type TagLevel } from "./tags.ts";

const LEVELS: readonly TagLevel[] = ["company", "mailbox"];

export function TagGroups({ onPick }: { onPick: (token: string) => void }) {
  const names = useTagNames();
  return LEVELS.map((level) => (
    <DropdownMenuGroup key={level}>
      <DropdownMenuLabel>{mgw(`tags.${level}`)}</DropdownMenuLabel>
      {names[level].map((name) => (
        <DropdownMenuItem
          key={name}
          onSelect={() => {
            onPick(tagToken(name));
          }}
        >
          {name.replace(/_/g, " ")}
        </DropdownMenuItem>
      ))}
    </DropdownMenuGroup>
  ));
}

export interface TagPickerProps {
  /** Which field it adds to, for its accessible name: "the signature". */
  field: string;
  /** Offers the unsubscribe link too: for a footer's opt-out line. */
  unsubscribe?: boolean;
  onPick: (token: string) => void;
}

export function TagPicker({ field, unsubscribe = false, onPick }: TagPickerProps) {
  return (
    <div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="quiet" aria-label={mgw("tags.addTo", { field })}>
            <Icon name="add" />
            {mgw("tags.add")}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          {unsubscribe ? (
            <DropdownMenuGroup>
              <DropdownMenuLabel>{mgw("tags.footer")}</DropdownMenuLabel>
              <DropdownMenuItem
                onSelect={() => {
                  onPick(tagToken(UNSUBSCRIBE_LINK));
                }}
              >
                {mgw("tags.unsubscribe")}
              </DropdownMenuItem>
            </DropdownMenuGroup>
          ) : null}
          <TagGroups onPick={onPick} />
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
