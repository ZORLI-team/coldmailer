/**
 * The workspace's Cloudflare API token (AC-F022-4): with one saved, the
 * missing SPF and DMARC records can be written for the admin. The token is
 * tested before it is saved, kept in the vault and shown only masked.
 */
import { Button, Field, Input, toast } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { mxw } from "../../components/messages.ts";
import type { DomainChanges, DomainList } from "../queries.ts";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";

interface CloudflareTokenProps {
  connection: DomainList["cloudflare"];
  save: DomainChanges["saveToken"];
  forget: DomainChanges["forgetToken"];
}

export function CloudflareToken({ connection, save, forget }: CloudflareTokenProps) {
  const [token, setToken] = useState("");
  const onSubmit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (token.trim() === "") return;
    save.mutate(
      { body: { token: token.trim() } },
      {
        onSuccess: () => {
          setToken("");
          toast(mxw("sendingDomains.cloudflare.saved"));
        },
      },
    );
  };
  return (
    <section className="ce-app-settings" aria-label={mxw("sendingDomains.cloudflare.heading")}>
      <h2 className="ui-title">{mxw("sendingDomains.cloudflare.heading")}</h2>
      <p className="ui-body">{mxw("sendingDomains.cloudflare.text")}</p>
      {connection.connected ? (
        <div className="ce-app-settings__row">
          <span className="ui-small">
            {mxw("sendingDomains.cloudflare.connected", { masked: connection.masked ?? "" })}
          </span>
          <Button
            disabled={forget.isPending}
            onClick={() => {
              forget.mutate(
                {},
                { onSuccess: () => toast(mxw("sendingDomains.cloudflare.forgotten")) },
              );
            }}
          >
            {mxw("sendingDomains.cloudflare.forget")}
          </Button>
        </div>
      ) : (
        <form
          className="ce-app-form"
          aria-label={mxw("sendingDomains.cloudflare.heading")}
          onSubmit={onSubmit}
        >
          <Field
            label={mxw("sendingDomains.cloudflare.label")}
            hint={mxw("sendingDomains.cloudflare.hint")}
          >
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
              busy={save.isPending}
              type="submit"
              disabled={save.isPending || token.trim() === ""}
            >
              {save.isPending
                ? mxw("sendingDomains.cloudflare.testing")
                : mxw("sendingDomains.cloudflare.save")}
            </Button>
          </div>
        </form>
      )}
      <ApiProblem area="sendingDomains" error={save.error ?? forget.error} />
    </section>
  );
}
