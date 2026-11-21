/** Types for styles-source.mjs, the generator of @ce/ui's style files. */
export interface Token {
  name: string;
  value: string | Record<string, string>;
}

export interface TokensJson {
  name: string;
  version: number;
  color: { themes: { id: string }[]; tokens: Token[] };
  shadow: { tokens: Token[] };
  zIndex: { tokens: Token[] };
}

export const DESIGN_DIR: string;
export function readTokensJson(): TokensJson;
export function renderTokensCss(json: TokensJson): string;
export function renderTokenValues(json: TokensJson): string;
export function renderAll(): Promise<Record<string, string>>;
