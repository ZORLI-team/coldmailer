/**
 * Adding a webhook endpoint (F-048): its https address and the events it
 * takes. The signing secret comes back once and is shown until the person
 * has saved it.
 */
import { Button, CheckboxField, Field, Icon, Input } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { t } from "../../../../messages/index.ts";
import type { DeveloperChanges } from "../queries.ts";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { ShownOnce } from "./shown-once.tsx";

export interface AddEndpointProps {
  add: DeveloperChanges["addEndpoint"];
  events: readonly string[];
}

export function AddEndpoint({ add, events }: AddEndpointProps) {
  const [url, setUrl] = useState("");
  const [picked, setPicked] = useState<readonly string[]>([]);
  const [secret, setSecret] = useState<string | null>(null);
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
    <section className="ce-app-settings" aria-label={t("developers.add.heading")}>
      <h3 className="ui-heading">{t("developers.add.heading")}</h3>
      {secret === null ? null : (
        <ShownOnce
          title={t("developers.add.secretTitle")}
          label={t("developers.add.secret")}
          value={secret}
          onDone={() => {
            setSecret(null);
          }}
        />
      )}
      <form className="ce-app-form" aria-label={t("developers.add.heading")} onSubmit={onSubmit}>
        <Field label={t("developers.add.url")} hint={t("developers.add.urlHint")}>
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
          <legend className="ui-small">{t("developers.add.events")}</legend>
          {events.map((type) => (
            <CheckboxField
              key={type}
              label={type}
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
            type="submit"
            variant="primary"
            disabled={add.isPending || url.trim() === "" || picked.length === 0}
          >
            <Icon name="add" />
            {t("developers.add.submit")}
          </Button>
        </div>
      </form>
      <ApiProblem area="developers" error={add.error} />
    </section>
  );
}
