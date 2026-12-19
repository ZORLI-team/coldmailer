/**
 * One outside provider in a settings list (D-013): its name and what it
 * does, whether it runs (on, with the workspace's own key), the switch
 * that turns it on or off for the workspace, and adding, replacing or
 * forgetting its key. The key is only ever shown masked.
 */
import { Button, StatusChip, Switch } from "@ce/ui";
import { useState, type ReactNode } from "react";
import { ConfirmDialog } from "../../../../components/confirm-dialog.tsx";
import { diw } from "./messages.ts";

export interface OutsideProvider {
  readonly name: string;
  readonly enabled: boolean;
  /** The workspace's key, masked; null when none is saved. */
  readonly key: string | null;
  readonly ready: boolean;
}

export interface ProviderRowProps {
  provider: OutsideProvider;
  /** What the provider does here, in one short sentence. */
  role: ReactNode;
  busy: boolean;
  onToggle: (on: boolean) => void;
  onAddKey: () => void;
  onForgetKey: () => void;
}

function statusOf({ enabled, key }: OutsideProvider): string {
  if (enabled && key !== null) return diw("outsideProviders.status.ready", { masked: key });
  if (enabled) return diw("outsideProviders.status.noKey");
  if (key !== null) return diw("outsideProviders.status.offWithKey", { masked: key });
  return diw("outsideProviders.status.off");
}

export function ProviderRow({
  provider,
  role,
  busy,
  onToggle,
  onAddKey,
  onForgetKey,
}: ProviderRowProps) {
  const { name } = provider;
  // A forgotten key cannot be shown again, so it asks first (CR-139).
  const [asking, setAsking] = useState(false);
  return (
    <li className="ce-app-settings__row" aria-label={name}>
      <span className="ce-app-settings__text">
        <span className="ce-app-settings__title">
          {name}{" "}
          {provider.ready ? (
            <StatusChip tone="positive">{diw("outsideProviders.chip.running")}</StatusChip>
          ) : provider.enabled ? (
            <StatusChip tone="caution">{diw("outsideProviders.chip.needsKey")}</StatusChip>
          ) : (
            <StatusChip>{diw("outsideProviders.chip.off")}</StatusChip>
          )}
        </span>
        <span className="ui-small">{role}</span>
        <span className="ui-small">{statusOf(provider)}</span>
      </span>
      <span className="ce-app-form__actions">
        <Switch
          label={diw("outsideProviders.use", { name })}
          checked={provider.enabled}
          disabled={busy}
          onCheckedChange={onToggle}
        />
        {provider.key === null ? (
          <Button disabled={busy} onClick={onAddKey}>
            {diw("outsideProviders.addKey", { name })}
          </Button>
        ) : (
          <>
            <Button
              variant="quiet"
              disabled={busy}
              onClick={() => {
                setAsking(true);
              }}
            >
              {diw("outsideProviders.forgetKey", { name })}
            </Button>
            <ConfirmDialog
              open={asking}
              onOpenChange={setAsking}
              title={diw("outsideProviders.forgetTitle", { name })}
              text={diw("outsideProviders.forgetText", { name })}
              confirmLabel={diw("outsideProviders.forgetConfirm")}
              caution
              busy={busy}
              onConfirm={() => {
                setAsking(false);
                onForgetKey();
              }}
            />
            <Button disabled={busy} onClick={onAddKey}>
              {diw("outsideProviders.replaceKey", { name })}
            </Button>
          </>
        )}
      </span>
    </li>
  );
}
