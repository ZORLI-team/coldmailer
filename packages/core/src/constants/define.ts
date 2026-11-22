/**
 * How a policy constant is written: its value carries its unit in its type,
 * so `DAILY_CAP_WARMED` is a number measured in "emails/day" (AC-F003-1).
 */

declare const unitBrand: unique symbol;

/** A value tagged with its unit. It is still a plain number or string at runtime. */
export type Measured<Unit extends string, Value = number> = Value & {
  readonly [unitBrand]: Unit;
};

/** Who may change a constant: code only, the instance admin, or a workspace admin. */
export type ConstantScope = "fixed" | "instance" | "workspace";

type Scalar = number | string;
type Widen<Value> = Value extends number ? number : string;

/**
 * The branded form of a constant's value. A list is branded as a whole, so
 * `TRACKING_BLOCKED_COUNTRIES.includes(country)` still takes a plain string.
 */
export type MeasuredValue<Value, Unit extends string> = Value extends readonly (infer Item)[]
  ? Measured<Unit, readonly Widen<Item>[]>
  : Measured<Unit, Widen<Value>>;

/** A policy constant as listed in docs/plan/CONSTANTS.md. */
export interface PolicyConstant<Value, Unit extends string> {
  readonly value: Value;
  readonly unit: Unit;
  readonly scope: ConstantScope;
}

export function policy<const Value extends Scalar | readonly Scalar[], const Unit extends string>(
  value: Value,
  unit: Unit,
  scope: ConstantScope,
): PolicyConstant<MeasuredValue<Value, Unit>, Unit> {
  const measured = Object.freeze(value) as unknown as MeasuredValue<Value, Unit>;
  return Object.freeze({ value: measured, unit, scope });
}
