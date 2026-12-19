/**
 * The workspace's keys for model providers (D-024: kept in the vault, shown
 * only masked). A key is entered in a side sheet; saving or forgetting one needs
 * a recent sign-in, which the API asks for when it is too old. With
 * `scope="instance"` it lists the instance's keys for instance admins
 * (CR-145, audit finding R5).
 */
import { Button, Field, Input, Sheet, SheetClose, SheetContent, toast } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { t } from "../../../../messages/index.ts";
import { mow, type ModelsWord } from "./messages.ts";
import type { ModelChanges, ModelProvider } from "../queries.ts";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { ConfirmDialog } from "../../../../components/confirm-dialog.tsx";

type KeyScope = "workspace" | "instance";

type KeyWords = Record<
  | "heading"
  | "text"
  | "add"
  | "forget"
  | "forgetTitle"
  | "forgetText"
  | "forgotten"
  | "saved"
  | "dialogTitle",
  ModelsWord
>;

const WORDS: Record<KeyScope, KeyWords> = {
  workspace: {
    heading: "models.keys.heading",
    text: "models.keys.text",
    add: "models.keys.add",
    forget: "models.keys.forget",
    forgetTitle: "models.keys.forgetTitle",
    forgetText: "models.keys.forgetText",
    forgotten: "models.keys.forgotten",
    saved: "models.keys.saved",
    dialogTitle: "models.keys.dialogTitle",
  },
  instance: {
    heading: "models.instanceKeys.heading",
    text: "models.instanceKeys.text",
    add: "models.instanceKeys.add",
    forget: "models.instanceKeys.forget",
    forgetTitle: "models.instanceKeys.forgetTitle",
    forgetText: "models.instanceKeys.forgetText",
    forgotten: "models.instanceKeys.forgotten",
    saved: "models.instanceKeys.done",
    dialogTitle: "models.instanceKeys.dialogTitle",
  },
};

type SaveKey = ModelChanges["saveKey"] | ModelChanges["saveInstanceKey"];

interface ProviderKeysProps {
  providers: readonly ModelProvider[];
  changes: Pick<ModelChanges, "saveKey" | "forgetKey" | "saveInstanceKey" | "forgetInstanceKey">;
  scope?: KeyScope;
}

function statusOf(provider: ModelProvider, scope: KeyScope): string {
  const saved = provider.keys[scope];
  if (saved !== null)
    return mow(scope === "instance" ? "models.instanceKeys.saved" : "models.keys.workspace", {
      masked: saved,
    });
  if (scope === "workspace" && provider.keys.instance !== null) return mow("models.keys.instance");
  return provider.key === "optional" ? mow("models.keys.optional") : mow("models.keys.missing");
}

function KeySheet({
  provider,
  save,
  scope,
  onClose,
}: {
  provider: ModelProvider;
  save: SaveKey;
  scope: KeyScope;
  onClose: () => void;
}) {
  const formId = `model-key-form-${scope}`;
  const [key, setKey] = useState("");
  const onSubmit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (key.trim() === "") return;
    save.mutate(
      { path: { provider: provider.id }, body: { key: key.trim() } },
      {
        onSuccess: () => {
          toast(mow(WORDS[scope].saved, { provider: provider.name }));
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
        title={mow(WORDS[scope].dialogTitle, { provider: provider.name })}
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
              form={formId}
              variant="primary"
              disabled={save.isPending || key.trim() === ""}
            >
              {mow("models.keys.save")}
            </Button>
          </>
        }
      >
        <form id={formId} className="ce-app-form" onSubmit={onSubmit}>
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

export function ProviderKeys({ providers, changes, scope = "workspace" }: ProviderKeysProps) {
  const words = WORDS[scope];
  const instance = scope === "instance";
  const save = instance ? changes.saveInstanceKey : changes.saveKey;
  const forget = instance ? changes.forgetInstanceKey : changes.forgetKey;
  const [editing, setEditing] = useState<ModelProvider | null>(null);
  const [forgetting, setForgetting] = useState<ModelProvider | null>(null);
  const keyed = providers.filter((provider) => provider.key !== "none");
  return (
    <section className="ce-app-settings" aria-label={mow(words.heading)}>
      <h2 className="ui-title">{mow(words.heading)}</h2>
      <p className="ui-body">{mow(words.text)}</p>
      <ul className="ce-app-settings__list">
        {keyed.map((provider) => {
          const saved = provider.keys[scope];
          const status = statusOf(provider, scope);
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
                  {mow(words.add, { provider: provider.name })}
                </Button>
              ) : (
                <Button
                  disabled={forget.isPending}
                  onClick={() => {
                    setForgetting(provider);
                  }}
                >
                  {mow(words.forget, { provider: provider.name })}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      <ApiProblem area="models" error={forget.error} />
      {/* A forgotten key cannot be shown again, so it asks first (CR-139). */}
      <ConfirmDialog
        open={forgetting !== null}
        onOpenChange={(open) => {
          if (!open) setForgetting(null);
        }}
        title={mow(words.forgetTitle, { provider: forgetting?.name ?? "" })}
        text={mow(words.forgetText, { provider: forgetting?.name ?? "" })}
        confirmLabel={mow("models.keys.forgetConfirm")}
        caution
        busy={forget.isPending}
        onConfirm={() => {
          if (forgetting === null) return;
          const chosen = forgetting;
          forget.mutate(
            { path: { provider: chosen.id } },
            {
              onSuccess: () => toast(mow(words.forgotten, { provider: chosen.name })),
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
          save={save}
          scope={scope}
          onClose={() => {
            setEditing(null);
          }}
        />
      )}
    </section>
  );
}
