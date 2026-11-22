/**
 * What the sign-in page shows when the return from BuildBase did not sign
 * anyone in (CR-117): never another automatic sign-in. A refused client
 * secret is the instance's problem, so it says how an admin fixes it,
 * including the SETUP_TOKEN recovery for when nobody can sign in.
 */
import { Notice, TextLink } from "@ce/ui";
import { st } from "./messages.ts";

export const CLIENT_SECRET_REFUSED = "buildbase.client_secret_refused";
export const RECOVERY_PATH = "/setup?recover=1";

export function SignInFailed({ code }: { code: string }) {
  if (code !== CLIENT_SECRET_REFUSED)
    return (
      <Notice tone="caution" title={st("failed.title")} role="alert">
        {st("failed.text")}
      </Notice>
    );
  return (
    <Notice tone="caution" title={st("clientRefused.title")} role="alert">
      <p>{st("clientRefused.text")}</p>
      <p>{st("clientRefused.fix")}</p>
      <TextLink href={RECOVERY_PATH}>{st("clientRefused.link")}</TextLink>
    </Notice>
  );
}
