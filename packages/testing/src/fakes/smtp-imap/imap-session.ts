/**
 * A fake IMAP4rev1 server (RFC 3501, with UIDPLUS and SPECIAL-USE): LOGIN,
 * AUTHENTICATE PLAIN, CAPABILITY, LIST, SELECT, EXAMINE, STATUS, SEARCH,
 * FETCH, their UID forms, APPEND with literals, NOOP, CLOSE, UNSELECT and
 * LOGOUT. It speaks only over TLS (port 993).
 */
import type { MailHostCore } from "./core.ts";
import { decodePlain, takeMailFailure } from "./core.ts";
import { fetchResponse, parseFetchItems } from "./imap-fetch.ts";
import { compileSearch, SearchSyntaxError } from "./imap-search.ts";
import type { Token } from "./imap-syntax.ts";
import { inSet, isSequenceSet, LITERAL_MARK, quote, textOf, tokenize } from "./imap-syntax.ts";
import { LineBuffer, TaskQueue } from "./line-buffer.ts";
import type { Session, Wire } from "./socket.ts";
import type { ImapFolder, MailAccount } from "./state.ts";
import { accountByUsername, appendMessage, findFolder } from "./state.ts";

const CAPABILITIES = "IMAP4rev1 UIDPLUS SPECIAL-USE AUTH=PLAIN SASL-IR";
const FLAGS = "\\Seen \\Answered \\Flagged \\Deleted \\Draft";

export function imapSession(core: MailHostCore, wire: Wire): Session {
  const input = new LineBuffer();
  const queue = new TaskQueue(() => {
    wire.end();
  });
  let user: MailAccount | null = null;
  let selected: ImapFolder | null = null;
  let pending: { parts: string[]; literals: Uint8Array[]; awaiting: number | null } | null = null;
  const say = (line: string) => {
    wire.send(`${line}\r\n`);
  };

  const signIn = (tag: string, username: string, password: string) => {
    const account = accountByUsername(core.state, username);
    if (takeMailFailure(core, "imap", "auth") || !account || account.password !== password) {
      say(`${tag} NO [AUTHENTICATIONFAILED] Invalid credentials (Failure)`);
      return;
    }
    user = account;
    say(`${tag} OK [CAPABILITY ${CAPABILITIES}] ${account.address} authenticated (Success)`);
  };

  const select = (tag: string, name: string, readOnly: boolean) => {
    const folder = user ? findFolder(user, name) : null;
    if (!folder) {
      say(`${tag} NO [NONEXISTENT] Unknown mailbox`);
      return;
    }
    selected = folder;
    say(`* FLAGS (${FLAGS})`);
    say(`* ${folder.messages.length} EXISTS`);
    say("* 0 RECENT");
    say(`* OK [UIDVALIDITY ${folder.uidValidity}] UIDs valid`);
    say(`* OK [UIDNEXT ${folder.uidNext}] Predicted next UID`);
    say(
      `${tag} OK [${readOnly ? "READ-ONLY" : "READ-WRITE"}] ${readOnly ? "EXAMINE" : "SELECT"} completed`,
    );
  };

  const search = (tag: string, args: Token[], byUid: boolean) => {
    if (!selected) {
      say(`${tag} BAD No mailbox selected`);
      return;
    }
    const folder = selected;
    try {
      const matches = compileSearch(args, folder);
      const hits = folder.messages.flatMap((m, i) =>
        matches(m, i + 1) ? [byUid ? m.uid : i + 1] : [],
      );
      say(`* SEARCH${hits.map((hit) => ` ${hit}`).join("")}`);
      say(`${tag} OK SEARCH completed`);
    } catch (error) {
      if (!(error instanceof SearchSyntaxError)) throw error;
      say(`${tag} BAD ${error.message}`);
    }
  };

  const fetch = (tag: string, text: string, byUid: boolean) => {
    if (!selected) {
      say(`${tag} BAD No mailbox selected`);
      return;
    }
    const [set = "", ...rest] = text.split(" ");
    const items = parseFetchItems(rest.join(" "));
    if (!isSequenceSet(set) || items === null) {
      say(`${tag} BAD Unsupported FETCH`);
      return;
    }
    const maxUid = Math.max(0, ...selected.messages.map((m) => m.uid));
    selected.messages.forEach((message, i) => {
      const hit = byUid
        ? inSet(set, message.uid, maxUid)
        : inSet(set, i + 1, selected?.messages.length ?? 0);
      if (hit) wire.send(fetchResponse(message, i + 1, items, byUid));
    });
    say(`${tag} OK FETCH completed`);
  };

  const append = async (tag: string, args: Token[]) => {
    const name = textOf(args[0]);
    const literal = args.at(-1);
    const flags = args.find((token) => token.t === "list");
    const folder = user && name !== null ? findFolder(user, name) : null;
    if (!folder) {
      say(`${tag} NO [TRYCREATE] Unknown mailbox`);
      return;
    }
    if (literal?.t !== "lit") {
      say(`${tag} BAD APPEND needs a literal`);
      return;
    }
    const flagNames = flags?.t === "list" ? flags.v.flatMap((f) => textOf(f) ?? []) : [];
    const message = await appendMessage(folder, literal.v, core.clock.now(), flagNames);
    say(`${tag} OK [APPENDUID ${folder.uidValidity} ${message.uid}] APPEND completed`);
  };

  const run = async (text: string, literals: Uint8Array[]) => {
    const [tag = "*", verb = "", ...rest] = text.split(" ");
    const upper = verb.toUpperCase();
    const restText = rest.join(" ");
    const args = tokenize(restText, literals);
    if (user && takeMailFailure(core, "imap", "rate_limited")) {
      say(`${tag} NO [LIMIT] Too many requests, try again later`);
      return;
    }
    if (upper === "CAPABILITY") {
      say(`* CAPABILITY ${CAPABILITIES}`);
      say(`${tag} OK CAPABILITY completed`);
      return;
    }
    if (upper === "NOOP") {
      say(`${tag} OK NOOP completed`);
      return;
    }
    if (upper === "LOGOUT") {
      say("* BYE Logging out");
      say(`${tag} OK LOGOUT completed`);
      wire.end();
      return;
    }
    if (upper === "LOGIN") {
      signIn(tag, textOf(args[0]) ?? "", textOf(args[1]) ?? "");
      return;
    }
    if (upper === "AUTHENTICATE") {
      const decoded =
        (textOf(args[0]) ?? "").toUpperCase() === "PLAIN"
          ? decodePlain(textOf(args[1]) ?? "")
          : null;
      if (decoded) signIn(tag, decoded.username, decoded.password);
      else say(`${tag} NO Unsupported`);
      return;
    }
    if (!user) {
      say(`${tag} BAD Not authenticated`);
      return;
    }
    const account = user;
    if (upper === "LIST") {
      for (const folder of account.folders) {
        const attributes = ["\\HasNoChildren", ...(folder.specialUse ? [folder.specialUse] : [])];
        say(`* LIST (${attributes.join(" ")}) "/" ${quote(folder.name)}`);
      }
      say(`${tag} OK LIST completed`);
      return;
    }
    if (upper === "SELECT" || upper === "EXAMINE") {
      select(tag, textOf(args[0]) ?? "", upper === "EXAMINE");
      return;
    }
    if (upper === "STATUS") {
      const folder = findFolder(account, textOf(args[0]) ?? "");
      if (!folder) {
        say(`${tag} NO [NONEXISTENT] Unknown mailbox`);
        return;
      }
      const values = `MESSAGES ${folder.messages.length} UIDNEXT ${folder.uidNext} UIDVALIDITY ${folder.uidValidity}`;
      say(`* STATUS ${quote(folder.name)} (${values})`);
      say(`${tag} OK STATUS completed`);
      return;
    }
    if (upper === "SEARCH") {
      search(tag, args, false);
      return;
    }
    if (upper === "FETCH") {
      fetch(tag, restText, false);
      return;
    }
    if (upper === "UID") {
      const [sub = "", ...subRest] = rest;
      if (sub.toUpperCase() === "SEARCH") {
        search(tag, args.slice(1), true);
        return;
      }
      if (sub.toUpperCase() === "FETCH") {
        fetch(tag, subRest.join(" "), true);
        return;
      }
      say(`${tag} BAD Unsupported UID command`);
      return;
    }
    if (upper === "APPEND") return append(tag, args);
    if (upper === "CLOSE" || upper === "UNSELECT") {
      selected = null;
      say(`${tag} OK ${upper} completed`);
      return;
    }
    say(`${tag} BAD Unknown command`);
  };

  const pump = async () => {
    for (;;) {
      if (pending?.awaiting != null) {
        const bytes = input.take(pending.awaiting);
        if (bytes === null) return;
        pending.literals.push(bytes);
        pending.awaiting = null;
      }
      const line = input.line();
      if (line === null) return;
      const literal = /\{(\d+)\}$/.exec(line);
      const current = pending ?? { parts: [], literals: [], awaiting: null };
      if (literal) {
        current.parts.push(
          `${line.slice(0, literal.index)}${LITERAL_MARK}${current.literals.length}`,
        );
        current.awaiting = Number(literal[1]);
        pending = current;
        say("+ Ready for literal data");
        continue;
      }
      pending = null;
      await run([...current.parts, line].join(""), current.literals);
    }
  };

  return {
    start() {
      if (!wire.secure) {
        wire.end();
        return;
      }
      if (takeMailFailure(core, "imap", "unavailable")) {
        say("* BYE [UNAVAILABLE] Server unavailable, try again later");
        wire.end();
        return;
      }
      say(`* OK [CAPABILITY ${CAPABILITIES}] ${core.imapHost} fake IMAP ready`);
    },
    receive(bytes) {
      input.push(bytes);
      queue.run(pump);
    },
  };
}
