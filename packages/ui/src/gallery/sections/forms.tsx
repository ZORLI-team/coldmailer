import { useState } from "react";
import { CheckboxField } from "../../components/checkbox.tsx";
import { Field } from "../../components/field.tsx";
import { FileDrop } from "../../components/file-drop.tsx";
import { Input, LetterTextarea, Textarea } from "../../components/input.tsx";
import { RadioGroup, RadioGroupItem } from "../../components/radio-group.tsx";
import { SegmentedControl } from "../../components/segmented-control.tsx";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../components/select.tsx";
import { Switch } from "../../components/switch.tsx";
import { GallerySection, type SectionProps } from "./section.tsx";

const autonomy = [
  { value: "draft", label: "Draft only" },
  { value: "ask", label: "Ask first" },
  { value: "autopilot", label: "Autopilot" },
] as const;

export function FormsSection({ prefix }: SectionProps) {
  const [level, setLevel] = useState<(typeof autonomy)[number]["value"]>("ask");
  const [files, setFiles] = useState<string[]>([]);
  return (
    <>
      <GallerySection title="Field">
        <div className="ce-ui-gallery__grid">
          <Field label="Mailbox address" hint="The address prospects see.">
            <Input id={`${prefix}-mailbox`} type="email" placeholder="sam@trybrightside.co" />
          </Field>
          <Field label="SMTP port" error="Port 25 is blocked. Use 465 or 587.">
            <Input id={`${prefix}-port`} inputMode="numeric" defaultValue="25" />
          </Field>
          <Field label="Sending mailbox">
            {(control) => (
              <Select defaultValue="sam">
                <SelectTrigger {...control}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="sam">sam@trybrightside.co</SelectItem>
                  <SelectItem value="alex">alex@trybrightside.co</SelectItem>
                </SelectContent>
              </Select>
            )}
          </Field>
          <Field label="Notes for the agent">
            <Textarea id={`${prefix}-notes`} placeholder="Agencies with 20 to 200 staff" />
          </Field>
          <Field label="Reply">
            <LetterTextarea
              id={`${prefix}-reply`}
              defaultValue="Hi Priya, yes: InvoiceBot syncs with QuickBooks Online both ways."
            />
          </Field>
        </div>
      </GallerySection>
      <GallerySection title="Switch, checkbox and radio">
        <div className="ce-ui-gallery__stack">
          <Switch label="Track opens" defaultChecked />
          <Switch label="Track clicks" />
          <CheckboxField label="Stop the sequence for everyone at the company" defaultChecked />
          <CheckboxField label="Skip contacts without a verified email" />
          <RadioGroup defaultValue="weekdays" aria-label="Sending days">
            <RadioGroupItem value="weekdays" label="Weekdays only" />
            <RadioGroupItem value="every-day" label="Every day" />
          </RadioGroup>
        </div>
      </GallerySection>
      <GallerySection title="SegmentedControl">
        <SegmentedControl
          label="What the agent may do"
          name={`${prefix}-autonomy`}
          options={autonomy}
          value={level}
          onValueChange={setLevel}
        />
      </GallerySection>
      <GallerySection title="FileDrop">
        <FileDrop
          purpose="Import companies from a CSV file"
          hint="One company per row with a domain column. Up to 5,000 rows."
          chooseLabel="Choose a CSV file"
          accept=".csv,text/csv"
          onFiles={(chosen) => {
            setFiles(chosen.map((file) => file.name));
          }}
        />
        {files.length === 0 ? null : <p className="ui-small">{files.join(", ")}</p>}
      </GallerySection>
    </>
  );
}
