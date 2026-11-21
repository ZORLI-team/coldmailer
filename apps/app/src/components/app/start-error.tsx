/**
 * Start-up failed: the app's or the API's configuration is missing, or the
 * API cannot be reached. Says what happened and what to do, names missing
 * variables (never values) and gives the reference to quote.
 */
import type { ApiError } from "@ce/client";
import { Button, ErrorPage } from "@ce/ui";
import { t } from "../../messages/index.ts";
import { NOT_CONFIGURED } from "../../lib/deployment.ts";

export interface StartErrorProps {
  error: ApiError;
  onRetry: () => void;
}

function missingOf(error: ApiError): string {
  const missing = error.details["missing"];
  return Array.isArray(missing) ? missing.join(", ") : "";
}

export function StartError({ error, onRetry }: StartErrorProps) {
  const notConfigured = error.is(NOT_CONFIGURED);
  return (
    <main className="ce-app-center">
      <ErrorPage
        code={t(notConfigured ? "start.notConfigured.code" : "start.unreachable.code")}
        title={t(notConfigured ? "start.notConfigured.title" : "start.unreachable.title")}
        text={
          notConfigured
            ? t("start.notConfigured.text", { missing: missingOf(error) })
            : t("start.unreachable.text")
        }
        reference={
          error.correlationId === null
            ? undefined
            : t("errors.reference", { id: error.correlationId })
        }
        actions={
          <Button variant="primary" onClick={onRetry}>
            {t("start.retry")}
          </Button>
        }
      />
    </main>
  );
}
