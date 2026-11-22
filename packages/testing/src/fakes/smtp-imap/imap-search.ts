/**
 * IMAP SEARCH (RFC 3501 section 6.4.4), the keys a mail adapter uses:
 * ALL, a sequence set, UID, HEADER, SUBJECT, FROM, TO, SINCE, BEFORE, SEEN,
 * UNSEEN, NOT, OR and parenthesised groups, AND-ed together. Text keys match
 * case-insensitively as substrings.
 */
import type { Token } from "./imap-syntax.ts";
import { inSet, isSequenceSet, parseSearchDate, textOf } from "./imap-syntax.ts";
import type { ImapFolder, ImapMessage } from "./state.ts";

type Matcher = (message: ImapMessage, seq: number) => boolean;

/** Thrown for a search the fake does not understand; the session answers BAD. */
export class SearchSyntaxError extends Error {}

function headerHas(message: ImapMessage, name: string, needle: string): boolean {
  const lower = needle.toLowerCase();
  return message.headers.all.some(
    (header) => header.key === name.toLowerCase() && header.value.toLowerCase().includes(lower),
  );
}

export function compileSearch(tokens: Token[], folder: ImapFolder): Matcher {
  let index = 0;
  const maxUid = () => Math.max(0, ...folder.messages.map((m) => m.uid));
  const next = (): Token => {
    const token = tokens[index];
    index += 1;
    if (!token) throw new SearchSyntaxError("Missing search argument");
    return token;
  };
  const argument = () => {
    const value = textOf(next());
    if (value === null) throw new SearchSyntaxError("Expected a string");
    return value;
  };

  const key = (): Matcher => {
    const token = next();
    if (token.t === "list") {
      const inner = compileSearch(token.v, folder);
      return inner;
    }
    const word = (textOf(token) ?? "").toUpperCase();
    if (isSequenceSet(word)) return (_m, seq) => inSet(word, seq, folder.messages.length);
    switch (word) {
      case "ALL":
        return () => true;
      case "UID": {
        const set = argument();
        if (!isSequenceSet(set)) throw new SearchSyntaxError("Bad UID set");
        return (m) => inSet(set, m.uid, maxUid());
      }
      case "HEADER": {
        const name = argument();
        const value = argument();
        return (m) => headerHas(m, name, value);
      }
      case "SUBJECT":
      case "FROM":
      case "TO": {
        const value = argument();
        return (m) => headerHas(m, word, value);
      }
      case "SINCE":
      case "BEFORE": {
        const day = parseSearchDate(argument());
        if (day === null) throw new SearchSyntaxError("Bad date");
        return word === "SINCE" ? (m) => m.internalDate >= day : (m) => m.internalDate < day;
      }
      case "SEEN":
        return (m) => m.flags.has("\\Seen");
      case "UNSEEN":
        return (m) => !m.flags.has("\\Seen");
      case "NOT": {
        const inner = key();
        return (m, seq) => !inner(m, seq);
      }
      case "OR": {
        const left = key();
        const right = key();
        return (m, seq) => left(m, seq) || right(m, seq);
      }
      default:
        throw new SearchSyntaxError(`Unsupported search key ${word}`);
    }
  };

  const all: Matcher[] = [];
  while (index < tokens.length) all.push(key());
  return (message, seq) => all.every((matcher) => matcher(message, seq));
}
