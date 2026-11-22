/**
 * Making an API key (AC-F048-3): a name and one of the workspace's roles;
 * the key may do what that role may (within your own permissions). The key
 * comes back once and is shown until the person has saved it.
 */
import {
  Button,
  Field,
  Icon,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { t } from "../../../../messages/index.ts";
import type { DeveloperChanges } from "../queries.ts";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { ShownOnce } from "./shown-once.tsx";

export interface MakeKeyProps {
  create: DeveloperChanges["createKey"];
  roles: readonly string[];
}

export function MakeKey({ create, roles }: MakeKeyProps) {
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const onSubmit = (event: SyntheticEvent) => {
    event.preventDefault();
    create.mutate(
      { body: { name: name.trim(), role } },
      {
        onSuccess: (answer) => {
          setToken(answer.token);
          setName("");
        },
      },
    );
  };
  return (
    <section className="ce-app-settings" aria-label={t("developers.key.heading")}>
      <h3 className="ui-heading">{t("developers.key.heading")}</h3>
      {token === null ? null : (
        <ShownOnce
          title={t("developers.key.tokenTitle")}
          label={t("developers.key.token")}
          value={token}
          onDone={() => {
            setToken(null);
          }}
        />
      )}
      <form className="ce-app-form" aria-label={t("developers.key.heading")} onSubmit={onSubmit}>
        <Field label={t("developers.key.name")}>
          <Input
            value={name}
            onChange={(event) => {
              setName(event.target.value);
            }}
          />
        </Field>
        <Field label={t("developers.key.role")} hint={t("developers.key.roleHint")}>
          {(wiring) => (
            <Select value={role} onValueChange={setRole}>
              <SelectTrigger {...wiring}>
                <SelectValue placeholder={t("developers.key.rolePick")} />
              </SelectTrigger>
              <SelectContent>
                {roles.map((each) => (
                  <SelectItem key={each} value={each}>
                    {each}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <div className="ce-app-form__actions">
          <Button
            type="submit"
            variant="primary"
            disabled={create.isPending || name.trim() === "" || role === ""}
          >
            <Icon name="keys" />
            {t("developers.key.submit")}
          </Button>
        </div>
      </form>
      <ApiProblem area="developers" error={create.error} />
    </section>
  );
}
