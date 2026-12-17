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
import { mt, type ConnectWord } from "./messages.ts";
import { useConnectSmtp, type ConnectOptions, type Visibility } from "../queries.ts";
import { Choice } from "./choice.tsx";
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
const PORT_LABELS: Readonly<Record<number, ConnectWord>> = {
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
          toast(mt(answer.reconnected ? "mailboxConnect.reconnected" : "mailboxConnect.done"));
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
              busy={connect.isPending}
              type="submit"
              form={formId}
              variant="primary"
              disabled={connect.isPending || !options.available.smtp}
            >
              {connect.isPending
                ? mt("mailboxConnect.smtp.testing")
                : mt("mailboxConnect.smtp.submit")}
            </Button>
          }
        />
      }
    >
      {options.available.smtp ? null : (
        <p className="ui-body">
          {mt("mailboxConnect.unavailable", { provider: mt("mailboxConnect.provider.smtp") })}
        </p>
      )}
      <Choice
        label={mt("mailboxConnect.visibility")}
        value={visibility}
        options={[
          { value: "personal", label: mt("mailboxConnect.visibility.personal") },
          { value: "shared", label: mt("mailboxConnect.visibility.shared") },
        ]}
        onChange={setVisibility}
      />
      <form
        id={formId}
        className="ce-wz__section"
        aria-label={mt("mailboxConnect.smtp.form")}
        onSubmit={submit}
      >
        <Field label={mt("mailboxConnect.smtp.address")}>
          <Input type="email" autoComplete="email" required {...field("address")} />
        </Field>
        <Field
          label={mt("mailboxConnect.smtp.username")}
          hint={mt("mailboxConnect.smtp.usernameHint")}
        >
          <Input autoComplete="username" {...field("username")} />
        </Field>
        <Field
          label={mt("mailboxConnect.smtp.password")}
          hint={mt("mailboxConnect.smtp.passwordHint")}
        >
          <Input type="password" autoComplete="new-password" required {...field("password")} />
        </Field>
        <Field label={mt("mailboxConnect.smtp.smtpHost")}>
          <Input required spellCheck={false} {...field("smtpHost")} />
        </Field>
        <Choice
          label={mt("mailboxConnect.smtp.smtpPort")}
          value={smtpPort}
          options={options.smtpPorts.map((port) => ({
            value: String(port),
            label: PORT_LABELS[port] === undefined ? String(port) : mt(PORT_LABELS[port]),
          }))}
          onChange={(value) => {
            setDraft({ ...draft, smtpPort: value });
          }}
        />
        <Field label={mt("mailboxConnect.smtp.imapHost")} hint={mt("mailboxConnect.smtp.imapHint")}>
          <Input required spellCheck={false} {...field("imapHost")} />
        </Field>
        <ApiProblem area="mailboxConnect" error={connect.error} />
      </form>
    </WizardQuestion>
  );
}
