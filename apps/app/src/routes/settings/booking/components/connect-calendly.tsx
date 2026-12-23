/**
 * Connecting Calendly (CR-158). Calendly has no screen for webhooks, so
 * the person pastes a personal access token and the subscription is made
 * for them. The token leaves the field once it is saved.
 */
import { Button, Field, Input, toast } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import type { BookingChanges } from "../queries.ts";
import { bkw } from "./messages.ts";
import { WithLink } from "./with-link.tsx";

const CALENDLY_TOKENS = "https://calendly.com/integrations/api_webhooks";

export function ConnectCalendly({ add }: { add: BookingChanges["add"] }) {
  const [token, setToken] = useState("");
  const onSubmit = (event: SyntheticEvent) => {
    event.preventDefault();
    add.mutate(
      { body: { provider: "calendly", token: token.trim() } },
      {
        onSuccess: () => {
          setToken("");
          toast(bkw("booking.calendly.connected"));
        },
      },
    );
  };
  return (
    <section className="ce-app-settings" aria-label={bkw("booking.calendly.heading")}>
      <h2 className="ui-title">{bkw("booking.calendly.heading")}</h2>
      <p className="ui-body">
        <WithLink text="booking.calendly.text" link="booking.calendly.link" to={CALENDLY_TOKENS} />
      </p>
      <form
        className="ce-app-form"
        aria-label={bkw("booking.calendly.heading")}
        onSubmit={onSubmit}
      >
        <Field label={bkw("booking.calendly.token")} hint={bkw("booking.calendly.hint")}>
          <Input
            type="password"
            autoComplete="off"
            value={token}
            onChange={(event) => {
              setToken(event.target.value);
            }}
          />
        </Field>
        <div className="ce-app-form__actions">
          <Button
            type="submit"
            variant="primary"
            busy={add.isPending}
            disabled={add.isPending || token.trim() === ""}
          >
            {bkw("booking.calendly.submit")}
          </Button>
        </div>
      </form>
      <ApiProblem area="booking" error={add.error} />
    </section>
  );
}
