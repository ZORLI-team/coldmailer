/**
 * The part of the standard `URL` this package uses. @ce/core compiles with no
 * browser, Node or Workers types, and every one of those runtimes has `URL`.
 */
declare class URL {
  constructor(url: string);
  static canParse(url: string): boolean;
  readonly protocol: string;
  readonly hostname: string;
  readonly port: string;
  readonly href: string;
  readonly username: string;
  readonly password: string;
}
