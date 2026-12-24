/** The fields of the product's own task types whose answers the product acts on (CR-185): those stay. */
import { AppError } from "@ce/core/errors";
import { fieldsReadOf, type TaskTypeContent } from "@ce/core/tasks";
import { TASK_ERRORS } from "../errors.ts";

/** Refuses a change to a field whose answer the product acts on: its name, kind, choices or need. */
export function assertFieldsKept(key: string, content: TaskTypeContent): void {
  const missing = fieldsReadOf(key).filter((needed) => {
    const field = content.fields.find(({ name }) => name === needed.name);
    // An optional one may go, or become required; what is there keeps its meaning.
    if (field === undefined) return needed.required;
    return (
      field.kind !== needed.kind ||
      (needed.required && !field.required) ||
      JSON.stringify(field.options ?? []) !== JSON.stringify(needed.options ?? [])
    );
  });
  if (missing.length > 0)
    throw new AppError(TASK_ERRORS.typeFieldNeeded, {
      details: { fields: missing.map(({ name }) => name) },
    });
}
