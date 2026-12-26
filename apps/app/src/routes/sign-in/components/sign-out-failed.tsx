/** The last sign-out was not confirmed by the API: says so, and signs out again (CR-225). */
import { isApiError, useSignOut } from "@ce/client";
import { Button, Notice } from "@ce/ui";
import { useSyncExternalStore } from "react";
import { SIGNED_OUT_CODE } from "../../../lib/reauth.ts";
import { signOutFailure } from "../../../lib/sign-out-failure.ts";
import { st } from "./messages.ts";

export function SignOutFailed() {
  const failed = useSyncExternalStore(signOutFailure.subscribe, signOutFailure.current);
  const done = () => {
    signOutFailure.set(false);
  };
  const again = useSignOut({
    onSuccess: done,
    onError: (error) => {
      if (isApiError(error, SIGNED_OUT_CODE)) done();
    },
  });
  if (!failed) return null;
  return (
    <Notice
      tone="caution"
      role="alert"
      title={st("signOut.title")}
      actions={
        <Button
          busy={again.isPending}
          onClick={() => {
            again.mutate({});
          }}
        >
          {st("signOut.again")}
        </Button>
      }
    >
      {st(again.isError ? "signOut.failed" : "signOut.text")}
    </Notice>
  );
}
