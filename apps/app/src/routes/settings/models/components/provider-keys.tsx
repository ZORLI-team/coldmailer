/**
 * The workspace's keys for model providers (D-024: kept in the vault, shown
 * only masked). A key is entered in a side sheet; saving or forgetting one needs
 * a recent sign-in, which the API asks for when it is too old.
 */
import { Button, Field, Input, Sheet, SheetClose, SheetContent, toast } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { t } from "../../../../messages/index.ts";
import { mow } from "./messages.ts";
import type { ModelChanges, ModelProvider } from "../queries.ts";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { ConfirmDialog } from "../../../../components/confirm-dialog.tsx";

const FORM_ID = "model-key-form";

interface ProviderKeysProps {
  providers: readonly ModelProvider[];
  changes: Pick<ModelChanges, "saveKey" | "forgetKey">;
}

function KeySheet({
  provider,
  save,
  onClose,
}: {
  provider: ModelProvider;
  save: ModelChanges["saveKey"];
  onClose: () => void;
}) {
  const [key, setKey] = useState("");
  const onSubmit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (key.trim() === "") return;
    save.mutate(
      { path: { provider: provider.id }, body: { key: key.trim() } },
      {
        onSuccess: () => {
          toast(mow("models.keys.saved", { provider: provider.name }));
          onClose();
        },
      },
    );
  };
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent
        title={mow("models.keys.dialogTitle", { provider: provider.name })}
        description={mow("models.keys.dialogText")}
        closeLabel={t("app.close")}
        footer={
          <>
            <SheetClose asChild>
              <Button>{t("app.cancel")}</Button>
            </SheetClose>
            <Button
              busy={save.isPending}
              type="submit"
              form={FORM_ID}
              variant="primary"
              disabled={save.isPending || key.trim() === ""}
            >
              {mow("models.keys.save")}
            </Button>
          </>
        }
      >
        <form id={FORM_ID} className="ce-app-form" onSubmit={onSubmit}>
          <Field label={mow("models.keys.label")} hint={mow("models.keys.hint")}>
            <Input
              type="password"
              autoComplete="off"
              value={key}
              onChange={(event) => {
                setKey(event.target.value);
              }}
            />
          </Field>
          <ApiProblem area="models" error={save.error} />
        </form>
      </SheetContent>
    </Sheet>
  );
}

export function ProviderKeys({ providers, changes }: ProviderKeysProps) {
  const [editing, setEditing] = useState<ModelProvider | null>(null);
  const [forgetting, setForgetting] = useState<ModelProvider | null>(null);
  const keyed = providers.filter((provider) => provider.key !== "none");
  return (
    <section className="ce-app-settings" aria-label={mow("models.keys.heading")}>
      <h2 className="ui-title">{mow("models.keys.heading")}</h2>
      <p className="ui-body">{mow("models.keys.text")}</p>
      <ul className="ce-app-settings__list">
        {keyed.map((provider) => {
          const saved = provider.keys.workspace;
          const status =
            saved !== null
              ? mow("models.keys.workspace", { masked: saved })
              : provider.keys.instance !== null
                ? mow("models.keys.instance")
                : provider.key === "optional"
                  ? mow("models.keys.optional")
                  : mow("models.keys.missing");
          return (
            <li key={provider.id} className="ce-app-settings__row">
              <span className="ce-app-settings__text">
                <span className="ce-app-settings__title">{provider.name}</span>
                <span className="ui-small">{status}</span>
              </span>
              {saved === null ? (
                <Button
                  onClick={() => {
                    setEditing(provider);
                  }}
                >
                  {mow("models.keys.add", { provider: provider.name })}
                </Button>
              ) : (
                <Button
                  disabled={changes.forgetKey.isPending}
                  onClick={() => {
                    setForgetting(provider);
                  }}
                >
                  {mow("models.keys.forget", { provider: provider.name })}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      <ApiProblem area="models" error={changes.forgetKey.error} />
      {/* A forgotten key cannot be shown again, so it asks first (CR-139). */}
      <ConfirmDialog
        open={forgetting !== null}
        onOpenChange={(open) => {
          if (!open) setForgetting(null);
        }}
        title={mow("models.keys.forgetTitle", { provider: forgetting?.name ?? "" })}
        text={mow("models.keys.forgetText", { provider: forgetting?.name ?? "" })}
        confirmLabel={mow("models.keys.forgetConfirm")}
        caution
        busy={changes.forgetKey.isPending}
        onConfirm={() => {
          if (forgetting === null) return;
          const chosen = forgetting;
          changes.forgetKey.mutate(
            { path: { provider: chosen.id } },
            {
              onSuccess: () => toast(mow("models.keys.forgotten", { provider: chosen.name })),
              onSettled: () => {
                setForgetting(null);
              },
            },
          );
        }}
      />
      {editing === null ? null : (
        <KeySheet
          provider={editing}
          save={changes.saveKey}
          onClose={() => {
            setEditing(null);
          }}
        />
      )}
    </section>
  );
}
