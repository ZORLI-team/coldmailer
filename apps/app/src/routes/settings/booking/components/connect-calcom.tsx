/**
 * Connecting Cal.com (CR-158): the person names whose it is, then adds a
 * webhook in Cal.com with the address and secret shown here. The secret
 * comes back once and stays until they say it is added.
 */
import { Button, Field, Input, Notice } from "@ce/ui";
import { BOOKING_LABEL_MAX_CHARACTERS } from "@ce/core/constants";
import { useState, type SyntheticEvent } from "react";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { CopyValue } from "../../../../components/copy-value.tsx";
import type { BookingChanges } from "../queries.ts";
import { bkw, type BookingWord } from "./messages.ts";
import { WithLink } from "./with-link.tsx";

const CALCOM_WEBHOOKS = "https://app.cal.com/settings/developer/webhooks";

interface Given {
  readonly url: string;
  readonly secret: string;
}

function Steps({ given, onDone }: { given: Given; onDone: () => void }) {
  const copy = (value: string, label: BookingWord, copyName: BookingWord) => (
    <CopyValue
      value={value}
      label={bkw(label)}
      copy={bkw("booking.copy")}
      copyName={bkw(copyName)}
      copied={bkw("booking.copied")}
      copyFailed={bkw("booking.copyFailed")}
    />
  );
  return (
    <div className="ce-booking__given">
      <Notice title={bkw("booking.steps.title")} role="status">
        <ol className="ce-booking__steps">
          <li>
            <WithLink text="booking.steps.open" link="booking.steps.link" to={CALCOM_WEBHOOKS} />
          </li>
          <li>{bkw("booking.steps.paste")}</li>
          <li>{bkw("booking.steps.events")}</li>
        </ol>
      </Notice>
      {copy(given.url, "booking.steps.address", "booking.copyAddress")}
      {copy(given.secret, "booking.steps.secret", "booking.copySecret")}
      <p className="ui-small">{bkw("booking.steps.once")}</p>
      <div className="ce-app-form__actions">
        <Button variant="secondary" onClick={onDone}>
          {bkw("booking.steps.done")}
        </Button>
      </div>
    </div>
  );
}

export function ConnectCalcom({ add }: { add: BookingChanges["add"] }) {
  const [label, setLabel] = useState("");
  const [given, setGiven] = useState<Given | null>(null);
  const onSubmit = (event: SyntheticEvent) => {
    event.preventDefault();
    add.mutate(
      { body: { provider: "calcom", label: label.trim() } },
      {
        onSuccess: ({ connection, secret }) => {
          setGiven({ url: connection.url, secret: secret ?? "" });
          setLabel("");
        },
      },
    );
  };
  return (
    <section className="ce-app-settings" aria-label={bkw("booking.calcom.heading")}>
      <h2 className="ui-title">{bkw("booking.calcom.heading")}</h2>
      <p className="ui-body">{bkw("booking.calcom.text")}</p>
      {given === null ? (
        <form
          className="ce-app-form"
          aria-label={bkw("booking.calcom.heading")}
          onSubmit={onSubmit}
        >
          <Field label={bkw("booking.calcom.label")} hint={bkw("booking.calcom.hint")}>
            <Input
              value={label}
              maxLength={BOOKING_LABEL_MAX_CHARACTERS}
              onChange={(event) => {
                setLabel(event.target.value);
              }}
            />
          </Field>
          <div className="ce-app-form__actions">
            <Button
              type="submit"
              variant="primary"
              busy={add.isPending}
              disabled={add.isPending || label.trim() === ""}
            >
              {bkw("booking.calcom.submit")}
            </Button>
          </div>
        </form>
      ) : (
        <Steps
          given={given}
          onDone={() => {
            setGiven(null);
          }}
        />
      )}
      <ApiProblem area="booking" error={add.error} />
    </section>
  );
}
