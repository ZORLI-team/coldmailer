/**
 * The decisions of an open task (CR-185): the one that moves it on, the one
 * beside it, and the rest under More. Saying yes while another task waits
 * offers to open that one, or to close (CR-237).
 */
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Icon,
} from "@ce/ui";
import { OFFERS_UPDATE } from "@ce/core/permissions";
import { useHolds } from "../../../lib/access.ts";
import type { TaskDetail } from "../queries.ts";
import { choicesFor, type Choice, type TaskStep } from "./actions.ts";
import { tkw, type TasksWord } from "./messages.ts";

/** The two ways to say yes when another task waits: go on to it, or close this one. */
const YES: Partial<Record<TaskStep, { next: TasksWord; close: TasksWord }>> = {
  approve: { next: "action.approveNext", close: "action.approveClose" },
  accept: { next: "action.acceptNext", close: "action.acceptClose" },
};

export function TaskButtons({
  task,
  onStep,
  onYes,
  busy,
}: {
  task: TaskDetail;
  /** Null when no other task waits for the person. */
  onYes: ((choice: Choice, goOn: boolean) => void) | null;
  onStep: (choice: Choice) => void;
  busy: boolean;
}) {
  const edits = useHolds(OFFERS_UPDATE) !== false;
  const { primary, secondary, more } = choicesFor(task);
  const yes = primary === null ? undefined : YES[primary.step];
  const rest = more.filter(({ step }) => (step !== "edit" && step !== "follow") || edits);
  const button = (choice: Choice | null, variant: "primary" | "secondary") =>
    choice === null ? null : (
      <Button
        variant={variant}
        disabled={busy}
        onClick={() => {
          onStep(choice);
        }}
      >
        {tkw(choice.label)}
      </Button>
    );
  return (
    <>
      {rest.length === 0 ? null : (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="quiet" disabled={busy}>
              {tkw("action.more")}
              <Icon name="openMenu" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {rest.map((choice) => (
              <DropdownMenuItem
                key={choice.step}
                danger={choice.step === "reject" || choice.step === "cancel"}
                onSelect={() => {
                  onStep(choice);
                }}
              >
                {tkw(choice.label)}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {button(secondary, "secondary")}
      {primary === null || yes === undefined || onYes === null ? (
        button(primary, "primary")
      ) : (
        <>
          <Button
            disabled={busy}
            onClick={() => {
              onYes(primary, false);
            }}
          >
            {tkw(yes.close)}
          </Button>
          <Button
            variant="primary"
            disabled={busy}
            onClick={() => {
              onYes(primary, true);
            }}
          >
            {tkw(yes.next)}
          </Button>
        </>
      )}
    </>
  );
}
