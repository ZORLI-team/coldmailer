/**
 * Any other mailbox, with SMTP and IMAP (T-093's second step for it; from
 * T-023's SMTP row, AC-F018-3): who sees its mail, the address, the
 * password (often an app password), the SMTP server on port 465 or 587 and
 * the IMAP server on port 993. The API signs in to both before it saves
 * anything; what failed is said here. The password is typed here only,
 * never given to an agent.
 */
import { Button, Field, Input, toast } from "@ce/ui";
import { useId, useState, type SyntheticEvent } from "react";
import type { WizardStep } from "../../../../components/wizard/steps.ts";
import { WizardFooter, WizardQuestion } from "../../../../components/wizard/wizard-frame.tsx";
import { t, type MessageKey } from "../../../../messages/index.ts";
import { useConnectSmtp, type ConnectOptions, type Visibility } from "../queries.ts";
import { Choice } from "./choice.tsx";
import { mt } from "./messages.ts";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import type { StepId } from "./steps.ts";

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

export interface SmtpStepProps {
  steps: readonly WizardStep<StepId>[];
  current: StepId;
  options: ConnectOptions;
  back: () => void;
  onConnected: (mailboxId: string, reconnected: boolean) => void;
}

export function SmtpStep({ steps, current, options, back, onConnected }: SmtpStepProps) {
  const formId = useId();
  const [visibility, setVisibility] = useState<Visibility>("personal");
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const connect = useConnectSmtp();
  const smtpPort = draft.smtpPort === "" ? String(options.smtpPorts[0] ?? "") : draft.smtpPort;
  const field = (key: keyof Draft) => ({
    value: draft[key],
    onChange: (event: { target: { value: string } }) => {
      setDraft({ ...draft, [key]: event.target.value });
    },
  });

  const submit = (event: SyntheticEvent) => {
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
          onConnected(answer.mailbox.id, answer.reconnected);
        },
      },
    );
  };

  return (
    <WizardQuestion
      steps={steps}
      current={current}
      title={mt("smtp.title")}
      text={mt("smtp.text")}
      footer={
        <WizardFooter
          onBack={back}
          primary={
            <Button
              type="submit"
              form={formId}
              variant="primary"
              disabled={connect.isPending || !options.available.smtp}
            >
              {connect.isPending
                ? t("mailboxConnect.smtp.testing")
                : t("mailboxConnect.smtp.submit")}
            </Button>
          }
        />
      }
    >
      {options.available.smtp ? null : (
        <p className="ui-body">
          {t("mailboxConnect.unavailable", { provider: t("mailboxConnect.provider.smtp") })}
        </p>
      )}
      <Choice
        label={t("mailboxConnect.visibility")}
        value={visibility}
        options={[
          { value: "personal", label: t("mailboxConnect.visibility.personal") },
          { value: "shared", label: t("mailboxConnect.visibility.shared") },
        ]}
        onChange={setVisibility}
      />
      <form
        id={formId}
        className="ce-wz__section"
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
        <Field label={t("mailboxConnect.smtp.imapHost")} hint={t("mailboxConnect.smtp.imapHint")}>
          <Input required spellCheck={false} {...field("imapHost")} />
        </Field>
        <ApiProblem area="mailboxConnect" error={connect.error} />
      </form>
    </WizardQuestion>
  );
}
