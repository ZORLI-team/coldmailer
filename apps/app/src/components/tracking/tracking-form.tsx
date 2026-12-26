/**
 * One tracking control (CR-145, F-046): whether opens and clicks are tracked
 * (on, off, or following the level above: the step follows its campaign, the
 * campaign the workspace's default) and the links never rewritten. Used for a
 * campaign and for each step of a sequence. Read only for someone who may
 * not launch campaigns; the API checks either way.
 */
import { Button, Field, SegmentedControl, Textarea, toast } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { ApiProblem, type ApiProblemProps } from "../problem/api-problem.tsx";
import { tw } from "./messages.ts";
import type { TrackingChange, TrackingControl } from "./queries.ts";

type Choice = "follow" | "on" | "off";

function choiceOf(value: boolean | null | undefined): Choice {
  if (value === true) return "on";
  if (value === false) return "off";
  return "follow";
}

function valueOf(choice: Choice): boolean | null {
  if (choice === "on") return true;
  if (choice === "off") return false;
  return null;
}

const OPTIONS = [
  { value: "follow", label: tw("tracking.follow") },
  { value: "on", label: tw("tracking.on") },
  { value: "off", label: tw("tracking.off") },
] as const;

export interface TrackingFormProps {
  /** The saved control, or null when this level follows the one above. */
  control: TrackingControl | null;
  /** False while the person may not change tracking. */
  editable: boolean;
  /** An archived campaign keeps its tracking, whoever asks. */
  archived?: boolean;
  saving: boolean;
  error: ApiProblemProps["error"];
  onSave: (change: TrackingChange, done: () => void) => void;
}

export function TrackingForm({
  control,
  editable,
  archived = false,
  saving,
  error,
  onSave,
}: TrackingFormProps) {
  const [opens, setOpens] = useState<Choice>(choiceOf(control?.opens));
  const [clicks, setClicks] = useState<Choice>(choiceOf(control?.clicks));
  const [links, setLinks] = useState((control?.untrackedLinks ?? []).join("\n"));

  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    const untrackedLinks = links
      .split("\n")
      .map((each) => each.trim())
      .filter((each) => each !== "");
    onSave({ opens: valueOf(opens), clicks: valueOf(clicks), untrackedLinks }, () =>
      toast(tw("tracking.saved")),
    );
  };

  return (
    <form className="ce-sequence__rule" onSubmit={submit}>
      <span className="ui-label" aria-hidden="true">
        {tw("tracking.opens")}
      </span>
      <SegmentedControl
        label={tw("tracking.opens")}
        options={OPTIONS}
        value={opens}
        onValueChange={setOpens}
        disabled={!editable}
      />
      <span className="ui-label" aria-hidden="true">
        {tw("tracking.clicks")}
      </span>
      <SegmentedControl
        label={tw("tracking.clicks")}
        options={OPTIONS}
        value={clicks}
        onValueChange={setClicks}
        disabled={!editable}
      />
      <Field label={tw("tracking.links")} hint={tw("tracking.linksHint")}>
        <Textarea
          value={links}
          disabled={!editable}
          onChange={(event) => {
            setLinks(event.target.value);
          }}
        />
      </Field>
      <ApiProblem area="campaigns" error={error} />
      {editable ? (
        <span>
          <Button type="submit" busy={saving}>
            {tw("tracking.save")}
          </Button>
        </span>
      ) : (
        <span className="ui-small">{tw(archived ? "tracking.archived" : "tracking.readOnly")}</span>
      )}
    </form>
  );
}
