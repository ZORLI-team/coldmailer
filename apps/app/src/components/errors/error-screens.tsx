/**
 * The error pages kept from the admin-dashboard (401, 403, 404, 500 and
 * maintenance), rebuilt on @ce/ui's ErrorPage: what happened in plain words
 * and a way forward (design/system/components/ErrorPage).
 */
import { isApiError } from "@ce/client";
import { Button, ErrorPage } from "@ce/ui";
import { Link, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { APP_ROUTES } from "@ce/core/app-routes";
import { HOME_SECTION, SIGN_IN_PATH } from "../../config/public-paths.ts";
import { t } from "../../messages/index.ts";

function HomeButton() {
  return (
    <Button asChild variant="primary">
      <Link to={APP_ROUTES.section} params={{ section: HOME_SECTION }}>
        {t("errors.home")}
      </Link>
    </Button>
  );
}

export function NotFoundScreen() {
  return (
    <ErrorPage
      code={t("errors.404.code")}
      title={t("errors.404.title")}
      text={t("errors.404.text")}
      actions={<HomeButton />}
    />
  );
}

export function UnauthorizedScreen() {
  return (
    <ErrorPage
      code={t("errors.401.code")}
      title={t("errors.401.title")}
      text={t("errors.401.text")}
      actions={
        <Button asChild variant="primary">
          <Link to={SIGN_IN_PATH}>{t("errors.401.action")}</Link>
        </Button>
      }
    />
  );
}

export function ForbiddenScreen() {
  return (
    <ErrorPage
      code={t("errors.403.code")}
      title={t("errors.403.title")}
      text={t("errors.403.text")}
      actions={<HomeButton />}
    />
  );
}

export function MaintenanceScreen() {
  return (
    <ErrorPage
      code={t("errors.503.code")}
      title={t("errors.503.title")}
      text={t("errors.503.text")}
    />
  );
}

/**
 * A page that failed: the reference to quote when it came from the API, and a
 * retry. Anything else is often a file the browser could not load, which it
 * keeps as failed until the page reloads (CR-225).
 */
export function GeneralErrorScreen({ error, reset }: Partial<ErrorComponentProps>) {
  const router = useRouter();
  const reference = isApiError(error) ? error.correlationId : null;
  return (
    <ErrorPage
      code={t("errors.500.code")}
      title={t("errors.500.title")}
      text={t(reference === null ? "errors.500.textNoReference" : "errors.500.text")}
      reference={reference === null ? undefined : t("errors.reference", { id: reference })}
      actions={
        <Button
          variant="primary"
          onClick={() => {
            if (!isApiError(error)) window.location.reload();
            reset?.();
            void router.invalidate();
          }}
        >
          {t("errors.retry")}
        </Button>
      }
    />
  );
}
