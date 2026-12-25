/**
 * What the operator of a hosted copy fills in when the site is built (CR-190):
 * the app's and the site's addresses, and the details the legal pages name.
 * They are build variables, so no domain or company detail is in the code. A
 * build without one shows a marked gap, which scripts/check-ready.mjs refuses
 * to deploy.
 */

/** The build variables the legal pages need, with the gap each one leaves. */
export const LEGAL_DETAILS = {
  company: { variable: "LEGAL_NAME", gap: "[company name]" },
  address: { variable: "LEGAL_ADDRESS", gap: "[company address]" },
  email: { variable: "LEGAL_EMAIL", gap: "[contact email]" },
  law: { variable: "LEGAL_LAW", gap: "[country]" },
} as const;

/** The build's variables. */
export type Variables = Readonly<Record<string, string | undefined>>;

/** `name`'s value without spaces around it, or undefined when it is not set. */
export function variable(name: string, variables: Variables = process.env): string | undefined {
  const value = variables[name]?.trim();
  return value === undefined || value === "" ? undefined : value;
}

/** An address from a build variable, without a closing slash; fails the build unless it is https. */
export function address(name: string, variables: Variables = process.env): string | undefined {
  const value = variable(name, variables);
  if (value === undefined) return undefined;
  if (!URL.canParse(value) || new URL(value).protocol !== "https:")
    throw new Error(`${name} must be an https address`);
  return value.replace(/\/+$/, "");
}
