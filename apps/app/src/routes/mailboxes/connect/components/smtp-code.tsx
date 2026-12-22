/**
 * Hosted mode: the code from the check email (CR-139). When the API sent a
 * check email to a new SMTP address but could not find it over IMAP, it
 * answers `mailbox.address_unproven`; the SMTP step then asks for the
 * 6-digit code that email carries and sends the same form again with it.
 * "Send a new code" sends the form without one, which mails a new code.
 */
import { isApiError } from "@ce/client";
import { SMTP_CODE_DIGITS } from "@ce/core/constants";
import { Button, Field, Input } from "@ce/ui";
import { mt } from "./messages.ts";

export const ADDRESS_UNPROVEN = "mailbox.address_unproven";

/** The check the API asked a code for: the address, and how long the code works. */
export interface CheckSent {
  readonly address: string;
  readonly minutes: number | null;
}

/** The check `error` asks a code for, or null. */
export function checkSentBy(error: unknown, address: string): CheckSent | null {
  if (!isApiError(error, ADDRESS_UNPROVEN)) return null;
  const minutes = error.details["codeMinutes"];
  return { address, minutes: typeof minutes === "number" ? minutes : null };
}

export interface SmtpCodeProps {
  check: CheckSent;
  code: string;
  onCode: (code: string) => void;
  onResend: () => void;
  busy: boolean;
}

export function SmtpCode({ check, code, onCode, onResend, busy }: SmtpCodeProps) {
  return (
    <section className="ce-wz__section" aria-label={mt("mailboxConnect.smtp.check.title")}>
      <h3 className="ui-heading">{mt("mailboxConnect.smtp.check.title")}</h3>
      <p className="ui-body">
        {check.minutes === null
          ? mt("mailboxConnect.smtp.check.text", { address: check.address })
          : mt("mailboxConnect.smtp.check.textMinutes", {
              address: check.address,
              minutes: check.minutes,
            })}
      </p>
      <Field label={mt("mailboxConnect.smtp.check.code")}>
        <Input
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          maxLength={SMTP_CODE_DIGITS}
          required
          value={code}
          onChange={(event) => {
            onCode(event.target.value.replace(/\D/g, ""));
          }}
        />
      </Field>
      <div>
        <Button type="button" variant="quiet" disabled={busy} onClick={onResend}>
          {mt("mailboxConnect.smtp.check.resend")}
        </Button>
      </div>
    </section>
  );
}
