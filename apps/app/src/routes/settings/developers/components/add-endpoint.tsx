/**
 * Adding a webhook endpoint (F-048): its https address and the events it
 * takes. The signing secret comes back once and is shown until the person
 * has saved it.
 */
import { Button, CheckboxField, Field, Icon, Input } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { dvw } from "./messages.ts";
import type { DeveloperChanges } from "../queries.ts";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { eventDescription } from "./labels.ts";
import { ShownOnce } from "./shown-once.tsx";

export interface AddEndpointProps {
  add: DeveloperChanges["addEndpoint"];
  events: readonly string[];
}

export function AddEndpoint({ add, events }: AddEndpointProps) {
  const [url, setUrl] = useState("");
  const [picked, setPicked] = useState<readonly string[]>([]);
  const [secret, setSecret] = useState<string | null>(null);
  const all = events.length > 0 && picked.length === events.length;
  const onSubmit = (event: SyntheticEvent) => {
    event.preventDefault();
    add.mutate(
      { body: { url: url.trim(), events: [...picked] } },
      {
        onSuccess: (answer) => {
          setSecret(answer.secret);
          setUrl("");
          setPicked([]);
        },
      },
    );
  };
  return (
    <section className="ce-app-settings" aria-label={dvw("developers.add.heading")}>
      <h3 className="ui-heading">{dvw("developers.add.heading")}</h3>
      {secret === null ? null : (
        <ShownOnce
          title={dvw("developers.add.secretTitle")}
          label={dvw("developers.add.secret")}
          value={secret}
          onDone={() => {
            setSecret(null);
          }}
        />
      )}
      <form className="ce-app-form" aria-label={dvw("developers.add.heading")} onSubmit={onSubmit}>
        <Field label={dvw("developers.add.url")} hint={dvw("developers.add.urlHint")}>
          <Input
            type="url"
            value={url}
            spellCheck={false}
            autoCapitalize="none"
            onChange={(event) => {
              setUrl(event.target.value);
            }}
          />
        </Field>
        <fieldset className="ce-developers__events">
          <legend className="ui-small">{dvw("developers.add.events")}</legend>
          <div className="ce-developers__pick">
            <Button
              onClick={() => {
                setPicked(all ? [] : events);
              }}
            >
              {dvw(all ? "developers.add.pickNone" : "developers.add.pickAll")}
            </Button>
            <span className="ui-small" role="status">
              {dvw("developers.add.picked", { picked: picked.length, events: events.length })}
            </span>
          </div>
          {events.map((type) => (
            <CheckboxField
              key={type}
              label={<EventLabel type={type} />}
              checked={picked.includes(type)}
              onCheckedChange={(checked) => {
                setPicked(
                  checked === true ? [...picked, type] : picked.filter((each) => each !== type),
                );
              }}
            />
          ))}
        </fieldset>
        <div className="ce-app-form__actions">
          <Button
            busy={add.isPending}
            type="submit"
            variant="primary"
            disabled={add.isPending || url.trim() === "" || picked.length === 0}
          >
            <Icon name="add" />
            {dvw("developers.add.submit")}
          </Button>
        </div>
      </form>
      <ApiProblem area="developers" error={add.error} />
    </section>
  );
}

/** "An email was sent" with `message.sent` beside it, so the id is still there to match. */
function EventLabel({ type }: { type: string }) {
  const description = eventDescription(type);
  if (description === undefined) return <code>{type}</code>;
  return (
    <span className="ce-developers__event">
      <span>{description}</span>
      <code className="ui-small ce-developers__event-id">{type}</code>
    </span>
  );
}
