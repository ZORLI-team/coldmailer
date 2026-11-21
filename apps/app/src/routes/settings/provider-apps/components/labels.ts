/** How a provider app reads in the table: its summary line, status chip and failures. */
import type { StatusChipProps } from "@ce/ui";
import { t } from "../../../../messages/index.ts";
import type { ProviderApp } from "../queries.ts";

type Tone = NonNullable<StatusChipProps["tone"]>;

const TONES: Record<ProviderApp["health"]["status"], Tone> = {
  active: "positive",
  testing: "caution",
  secret_expiring: "caution",
  secret_expired: "critical",
  broken: "critical",
  disabled: "neutral",
};

const DAY = new Intl.DateTimeFormat("en", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

export function providerName(app: Pick<ProviderApp, "provider">): string {
  return t(`providerApps.provider.${app.provider}`);
}

/** "Google, Internal, secret ending 4f2a", or the Microsoft secret's expiry. */
export function summaryOf(app: ProviderApp): string {
  const values = {
    provider: providerName(app),
    audience: t(`providerApps.audience.${app.audience}`),
    last4: app.secretMasked.slice(-4),
  };
  if (app.secretExpiresOn !== null)
    return t("providerApps.summaryExpiry", {
      ...values,
      date: DAY.format(new Date(`${app.secretExpiresOn}T00:00:00Z`)),
    });
  return t(
    app.secretMasked === "" ? "providerApps.summaryNoSecret" : "providerApps.summary",
    values,
  );
}

export function statusOf(app: ProviderApp): { label: string; tone: Tone } {
  const { status, secretExpiresInDays } = app.health;
  return {
    label: t(`providerApps.status.${status}`, { days: secretExpiresInDays ?? 0 }),
    tone: TONES[status],
  };
}

export function failuresOf(app: ProviderApp): string {
  const count = app.health.refreshFailures;
  if (count === 0) return t("providerApps.failures.none");
  return count === 1 ? t("providerApps.failures.one") : t("providerApps.failures.some", { count });
}
