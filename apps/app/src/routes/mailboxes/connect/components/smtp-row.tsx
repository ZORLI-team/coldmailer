/**
 * Any other mailbox, with SMTP and IMAP (AC-F018-3): the address, the
 * password (often an app password), the SMTP server on port 465 or 587 and
 * the IMAP server on port 993. The API signs in to both before it saves
 * anything; what failed is said here.
 */
import { Button, Field, Icon, Input, toast } from "@ce/ui";
import { useState } from "react";
import { t, type MessageKey } from "../../../../messages/index.ts";
import { useConnectSmtp, type ConnectOptions, type Visibility } from "../queries.ts";
import { Choice } from "./choice.tsx";
import { Problem } from "./problem.tsx";

interface Draft {
  address: string;
  username: string;
  password: string;
  smtpHost: string;
  smtpPort: string;
  imapHost: string;
}

/** How each accepted SMTP port secures the connection. */
const PORT_LABELS: Readonly<Record<number, MessageKey>> = {
  465: "mailboxConnect.smtp.port.465",
  587: "mailboxConnect.smtp.port.587",
};

const EMPTY: Draft = {
  address: "",
  username: "",
  password: "",
  smtpHost: "",
  smtpPort: "",
  imapHost: "",
};

export function SmtpRow({
  options,
  visibility,
}: {
  options: ConnectOptions;
  visibility: Visibility;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const connect = useConnectSmtp();
  const smtpPort = draft.smtpPort === "" ? String(options.smtpPorts[0] ?? "") : draft.smtpPort;
  const field = (key: keyof Draft) => ({
    value: draft[key],
    onChange: (event: { target: { value: string } }) => {
      setDraft({ ...draft, [key]: event.target.value });
    },
  });

  const submit = (event: { preventDefault: () => void }) => {
    event.preventDefault();
    const [imapPort] = options.imapPorts;
    if (imapPort === undefined) return;
    connect.mutate(
      {
        body: {
          address: draft.address.trim(),
          ...(draft.username.trim() === "" ? {} : { username: draft.username.trim() }),
          password: draft.password,
          smtp: { host: draft.smtpHost.trim(), port: Number(smtpPort) },
          imap: { host: draft.imapHost.trim(), port: imapPort },
          visibility,
        },
      },
      {
        onSuccess: (answer) => {
          toast(t(answer.reconnected ? "mailboxConnect.reconnected" : "mailboxConnect.done"));
          setDraft(EMPTY);
          setOpen(false);
        },
      },
    );
  };

  return (
    <li className="ce-app-settings__row">
      <Icon name="domain" />
      <div className="ce-app-settings__text">
        <span className="ce-app-settings__title">{t("mailboxConnect.smtp.title")}</span>
        <span className="ui-small">{t("mailboxConnect.smtp.text")}</span>
        {open ? (
          <form
            className="ce-app-form"
            aria-label={t("mailboxConnect.smtp.form")}
            onSubmit={submit}
          >
            <Field label={t("mailboxConnect.smtp.address")}>
              <Input type="email" autoComplete="email" required {...field("address")} />
            </Field>
            <Field
              label={t("mailboxConnect.smtp.username")}
              hint={t("mailboxConnect.smtp.usernameHint")}
            >
              <Input autoComplete="username" {...field("username")} />
            </Field>
            <Field
              label={t("mailboxConnect.smtp.password")}
              hint={t("mailboxConnect.smtp.passwordHint")}
            >
              <Input type="password" autoComplete="new-password" required {...field("password")} />
            </Field>
            <Field label={t("mailboxConnect.smtp.smtpHost")}>
              <Input required spellCheck={false} {...field("smtpHost")} />
            </Field>
            <Choice
              label={t("mailboxConnect.smtp.smtpPort")}
              value={smtpPort}
              options={options.smtpPorts.map((port) => ({
                value: String(port),
                label: PORT_LABELS[port] === undefined ? String(port) : t(PORT_LABELS[port]),
              }))}
              onChange={(value) => {
                setDraft({ ...draft, smtpPort: value });
              }}
            />
            <Field
              label={t("mailboxConnect.smtp.imapHost")}
              hint={t("mailboxConnect.smtp.imapHint")}
            >
              <Input required spellCheck={false} {...field("imapHost")} />
            </Field>
            <Problem error={connect.error} />
            <div className="ce-app-form__actions">
              <Button type="submit" variant="primary" disabled={connect.isPending}>
                {connect.isPending
                  ? t("mailboxConnect.smtp.testing")
                  : t("mailboxConnect.smtp.submit")}
              </Button>
              <Button
                type="button"
                onClick={() => {
                  setOpen(false);
                }}
              >
                {t("app.cancel")}
              </Button>
            </div>
          </form>
        ) : null}
        {!options.available.smtp ? (
          <span className="ui-small">
            {t("mailboxConnect.unavailable", { provider: t("mailboxConnect.provider.smtp") })}
          </span>
        ) : null}
      </div>
      {open ? null : (
        <Button
          disabled={!options.available.smtp}
          aria-expanded={open}
          onClick={() => {
            setOpen(true);
          }}
        >
          {t("mailboxConnect.smtp.form")}
        </Button>
      )}
    </li>
  );
}
