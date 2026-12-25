/**
 * What a result looks like (CR-188): the fields of a form filled in with
 * placeholders of the right kind, so an agent sees how to send a list, a
 * table or a source without trying. Words between < and > say what goes there.
 */
import type { TaskField, TaskValue } from "./form.ts";

export interface ExampleAnswer {
  name: string;
  value: TaskValue;
  source_url?: string;
  quote?: string;
}

function valueOf({ kind, label, options }: TaskField): TaskValue {
  switch (kind) {
    case "number":
      return 1;
    case "yes_no":
      return true;
    case "link":
      return "https://...";
    case "choice":
      return `<one of: ${(options ?? []).join(", ")}>`;
    case "list":
      return [`<${label}>`];
    case "table":
      return [Object.fromEntries((options ?? []).map((column) => [column, `<${column}>`]))];
    case "text":
      return `<${label}>`;
  }
}

/** One example answer for each field, in the order of the form. */
export const exampleAnswers = (fields: readonly TaskField[]): ExampleAnswer[] =>
  fields.map((field) => ({
    name: field.name,
    value: valueOf(field),
    ...(field.source
      ? { source_url: "https://...", quote: "<words copied exactly from that page>" }
      : {}),
  }));
