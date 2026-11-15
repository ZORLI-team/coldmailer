/**
 * MASTER_KEY is missing or wrong (D-024): the one thing setup cannot fix in
 * the browser, so the page says exactly where to set it.
 */
import { Notice } from "@ce/ui";
import { t } from "../../../messages/index.ts";
import type { SetupStatus } from "./access.ts";

export function VaultNotice({ status }: { status: SetupStatus | null }) {
  const detail = status !== null && status.vault.status === "error" ? status.vault.message : null;
  return (
    <Notice tone="caution" title={t("setup.vault.title")} role="alert">
      {t("setup.vault.text")}
      {detail === null ? null : (
        <span className="ce-app-reference">{t("setup.vault.detail", { message: detail })}</span>
      )}
    </Notice>
  );
}
