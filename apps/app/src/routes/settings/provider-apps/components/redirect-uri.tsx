/**
 * The redirect URI to register with Google or Microsoft (AC-F017-1), with
 * Copy beside it and the step-by-step guide for the provider's console
 * (CR-126): the one value a person must carry out of the app.
 */
import { Button, Field, Input, TextLink } from "@ce/ui";
import { GUIDES } from "../../../../components/guide/links.ts";
import { t } from "../../../../messages/index.ts";
import { copyText } from "../../components/copy-value.tsx";
import { paw } from "./messages.ts";

export function RedirectUri({
  value,
  provider,
}: {
  value: string;
  provider: "google" | "microsoft";
}) {
  return (
    <div className="ce-app-redirect">
      <Field label={paw("providerApps.form.redirect")} hint={paw("providerApps.form.redirectHint")}>
        <Input readOnly value={value} spellCheck={false} />
      </Field>
      <div className="ce-app-redirect__actions">
        <Button
          type="button"
          variant="secondary"
          aria-label={paw("providerApps.form.redirectCopyName")}
          onClick={() => {
            copyText(
              value,
              paw("providerApps.form.redirectCopied"),
              paw("providerApps.form.redirectCopyFailed"),
            );
          }}
        >
          {paw("providerApps.form.redirectCopy")}
        </Button>
        <TextLink
          standalone
          size="label"
          href={provider === "google" ? GUIDES.google : GUIDES.microsoft}
          external
          externalHint={t("link.newTab")}
        >
          {paw(
            provider === "google"
              ? "providerApps.form.guideGoogle"
              : "providerApps.form.guideMicrosoft",
          )}
        </TextLink>
      </div>
    </div>
  );
}
