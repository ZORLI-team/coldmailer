/**
 * Adding a tracking domain (AC-F045-1): a subdomain of the company's
 * website, and where its home page sends visitors (the parent domain when
 * left empty). The API creates the custom hostname at once, so the table
 * shows it Pending with the CNAME to add.
 */
import { Button, Field, Icon, Input, toast } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { tdw } from "./messages.ts";
import type { TrackingChanges } from "../queries.ts";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";

export function AddDomain({ add, ready }: { add: TrackingChanges["add"]; ready: boolean }) {
  const [hostname, setHostname] = useState("");
  const [website, setWebsite] = useState("");
  const onSubmit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (hostname.trim() === "") return;
    add.mutate(
      {
        body: {
          hostname: hostname.trim(),
          ...(website.trim() === "" ? {} : { websiteUrl: website.trim() }),
        },
      },
      {
        onSuccess: (answer) => {
          toast(tdw("trackingDomains.added", { hostname: answer.domain.hostname }));
          setHostname("");
          setWebsite("");
        },
      },
    );
  };
  return (
    <section className="ce-app-settings" aria-label={tdw("trackingDomains.add.heading")}>
      <h2 className="ui-title">{tdw("trackingDomains.add.heading")}</h2>
      <form
        className="ce-app-form"
        aria-label={tdw("trackingDomains.add.heading")}
        onSubmit={onSubmit}
      >
        <Field
          label={tdw("trackingDomains.add.hostname")}
          hint={tdw("trackingDomains.add.hostnameHint")}
        >
          <Input
            value={hostname}
            spellCheck={false}
            autoCapitalize="none"
            disabled={!ready}
            onChange={(event) => {
              setHostname(event.target.value);
            }}
          />
        </Field>
        <Field
          label={tdw("trackingDomains.add.website")}
          hint={tdw("trackingDomains.add.websiteHint")}
        >
          <Input
            type="url"
            value={website}
            spellCheck={false}
            autoCapitalize="none"
            disabled={!ready}
            onChange={(event) => {
              setWebsite(event.target.value);
            }}
          />
        </Field>
        <div className="ce-app-form__actions">
          <Button
            busy={add.isPending}
            type="submit"
            variant="primary"
            disabled={!ready || add.isPending || hostname.trim() === ""}
          >
            <Icon name="add" />
            {add.isPending ? tdw("trackingDomains.add.adding") : tdw("trackingDomains.add.submit")}
          </Button>
        </div>
      </form>
      <ApiProblem area="trackingDomains" error={add.error} />
    </section>
  );
}
