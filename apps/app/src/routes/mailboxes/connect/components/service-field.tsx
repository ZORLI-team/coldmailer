/** Picking the mail service whose servers to fill in (CR-174); another host's are typed. */
import { Field, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ce/ui";
import { MAIL_SERVICES, OTHER_SERVICE, type MailService } from "./mail-services.ts";
import { mt } from "./messages.ts";

export function ServiceField({
  value,
  onChange,
}: {
  value: string;
  /** The service picked, or null for another host. */
  onChange: (id: string, service: MailService | null) => void;
}) {
  const chosen = MAIL_SERVICES.find((service) => service.id === value);
  return (
    <Field
      label={mt("mailboxConnect.service.label")}
      hint={mt(chosen?.hint ?? "mailboxConnect.service.hint")}
    >
      {(control) => (
        <Select
          value={value}
          onValueChange={(id) => {
            onChange(id, MAIL_SERVICES.find((service) => service.id === id) ?? null);
          }}
        >
          <SelectTrigger {...control}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {MAIL_SERVICES.map((service) => (
              <SelectItem key={service.id} value={service.id}>
                {mt(service.name)}
              </SelectItem>
            ))}
            <SelectItem value={OTHER_SERVICE}>{mt("mailboxConnect.service.other")}</SelectItem>
          </SelectContent>
        </Select>
      )}
    </Field>
  );
}
