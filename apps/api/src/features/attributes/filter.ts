/**
 * Keeping only the records with a saved detail (CR-261): the `attribute`
 * query fields of the lists of companies and people, checked against the
 * attribute's type and turned into a condition on the list. Text and links
 * match when they hold the text in any case; the other types match exactly,
 * and numbers also by range.
 */
import { ATTRIBUTE_VALUE_MAX_CHARACTERS } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import { idPattern } from "@ce/core/ids";
import {
  and,
  attributeNotSet,
  attributeValueIs,
  type AttributeTarget,
  type AttributeTest,
  type ScopedRepository,
  type SQLiteColumn,
} from "@ce/db";
import { z } from "@hono/zod-openapi";
import { valueOfCell } from "./cells.ts";
import { ATTRIBUTE_ERRORS } from "./errors.ts";
import { definitionOf, type DefinitionRow } from "./store.ts";
import { checkValue } from "./validate.ts";

const attributeId = z.string().regex(idPattern("atr"));
const bound = z.coerce.number();

/** The query fields that filter a list by a saved detail. */
export const attributeQuery = {
  attribute: attributeId.optional().openapi({
    description:
      "Only records with a value for this attribute (CR-261); with `attributeValue`, `attributeAtLeast` or `attributeAtMost`, only those whose value passes.",
  }),
  attributeValue: z.string().trim().min(1).max(ATTRIBUTE_VALUE_MAX_CHARACTERS).optional().openapi({
    description:
      "The value of `attribute`: text and links match when they contain it, in any case; a number, a choice or `yes` and `no` match exactly.",
  }),
  attributeAtLeast: bound.optional().openapi({
    description: "For a number attribute: this value or more.",
  }),
  attributeAtMost: bound.optional().openapi({
    description: "For a number attribute: this value or less.",
  }),
  withoutAttribute: attributeId.optional().openapi({
    description: "Only records with no value for this attribute.",
  }),
};

export interface AttributeQuery {
  readonly attribute?: string | undefined;
  readonly attributeValue?: string | undefined;
  readonly attributeAtLeast?: number | undefined;
  readonly attributeAtMost?: number | undefined;
  readonly withoutAttribute?: string | undefined;
}

const misfit = (problem: string) =>
  new AppError(ATTRIBUTE_ERRORS.invalidValue, { details: { problem } });

function testOf(definition: DefinitionRow, query: AttributeQuery): AttributeTest {
  const { attributeValue: text, attributeAtLeast: atLeast, attributeAtMost: atMost } = query;
  const ranged = atLeast !== undefined || atMost !== undefined;
  if (ranged && definition.valueType !== "number")
    throw misfit("only a number attribute has a range");
  if (ranged && text !== undefined) throw misfit("a value or a range, not both");
  if (ranged) return { kind: "between", atLeast, atMost };
  if (text === undefined) return { kind: "any" };
  if (definition.valueType === "text" || definition.valueType === "link")
    return { kind: "contains", text };
  const value = valueOfCell(definition, text);
  if (value !== null) return { kind: "is", value };
  const checked = checkValue(definition, text);
  throw misfit(checked.ok ? "another value" : checked.problem);
}

async function used(repository: ScopedRepository, target: AttributeTarget, id: string) {
  const definition = await definitionOf(repository, id);
  if (definition.appliesTo !== target) throw new AppError(ATTRIBUTE_ERRORS.wrongTarget);
  return definition;
}

/** The condition `query` puts on the records of `table`, or undefined when it puts none. */
export async function attributeFilterOf(
  repository: ScopedRepository,
  target: AttributeTarget,
  table: { readonly id: SQLiteColumn; readonly workspaceId: SQLiteColumn },
  query: AttributeQuery,
): Promise<ReturnType<typeof and>> {
  const { attribute, withoutAttribute } = query;
  if (
    attribute === undefined &&
    [query.attributeValue, query.attributeAtLeast, query.attributeAtMost].some(
      (each) => each !== undefined,
    )
  )
    throw misfit("name the `attribute` too");
  const kept =
    attribute === undefined
      ? undefined
      : attributeValueIs(
          table.id,
          table.workspaceId,
          attribute,
          testOf(await used(repository, target, attribute), query),
        );
  if (withoutAttribute === undefined) return kept;
  await used(repository, target, withoutAttribute);
  return and(kept, attributeNotSet(table.id, table.workspaceId, withoutAttribute));
}
