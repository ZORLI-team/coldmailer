/**
 * A fake SMTP submission server (RFC 5321, 4954, 3207): EHLO, STARTTLS on
 * 587, AUTH PLAIN and LOGIN only once encrypted, MAIL FROM limited to the
 * signed-in address, RCPT TO, DATA with dot-unstuffing, RSET, NOOP, QUIT.
 * Accepted mail is recorded and delivered to local recipients' INBOX.
 */
import type { MailHostCore } from "./core.ts";
import { decodePlain, takeMailFailure } from "./core.ts";
import { LineBuffer, TaskQueue } from "./line-buffer.ts";
import type { Session, Wire } from "./socket.ts";
import type { MailAccount } from "./state.ts";
import { accountByUsername, appendMessage, findFolder } from "./state.ts";

const ADDRESS = /^<([^<>\s]*)>/;

export function smtpSession(core: MailHostCore, wire: Wire): Session {
  const input = new LineBuffer();
  const queue = new TaskQueue(() => {
    wire.end();
  });
  let greeted = false;
  let user: MailAccount | null = null;
  let login: { step: "user" | "password"; username: string } | null = null;
  let plainPending = false;
  let envelope: { from: string; to: string[] } | null = null;
  let data: string[] | null = null;
  const reply = (line: string) => {
    wire.send(`${line}\r\n`);
  };

  const authenticate = (username: string, password: string) => {
    const account = accountByUsername(core.state, username);
    if (takeMailFailure(core, "smtp", "auth") || !account || account.password !== password) {
      reply("535 5.7.8 Authentication credentials invalid");
      return;
    }
    user = account;
    reply("235 2.7.0 Authentication successful");
  };

  const finishData = async (lines: string[]) => {
    const text = lines.map((line) => (line.startsWith("..") ? line.slice(1) : line)).join("\r\n");
    const raw = new TextEncoder().encode(`${text}\r\n`);
    const current = envelope;
    envelope = null;
    if (current === null) return;
    core.state.submissions.push({ from: current.from, recipients: current.to, raw });
    const misfiled = takeMailFailure(core, "smtp", "misfile");
    for (const recipient of new Set(current.to)) {
      const account = core.state.accounts.get(recipient);
      const inbox = account ? findFolder(account, "INBOX") : null;
      if (inbox && !misfiled) await appendMessage(inbox, raw, core.clock.now());
    }
    reply(`250 2.0.0 OK queued as fake${core.state.submissions.length}`);
  };

  const command = (line: string) => {
    const [verb = "", ...rest] = line.split(" ");
    const args = rest.join(" ");
    const upper = verb.toUpperCase();
    if (["AUTH", "MAIL"].includes(upper) && !wire.secure) {
      core.insecure += 1;
      reply("530 5.7.0 Must issue a STARTTLS command first");
      return;
    }
    switch (upper) {
      case "EHLO":
      case "HELO": {
        greeted = true;
        const extensions = wire.secure
          ? ["AUTH PLAIN LOGIN", "SIZE 35882577", "8BITMIME"]
          : wire.canUpgrade
            ? ["STARTTLS", "SIZE 35882577", "8BITMIME"]
            : ["SIZE 35882577"];
        const lines = [`${core.smtpHost} at your service`, ...extensions];
        lines.forEach((text, i) => {
          reply(`250${i === lines.length - 1 ? " " : "-"}${text}`);
        });
        return;
      }
      case "STARTTLS":
        if (!wire.canUpgrade) {
          reply("454 4.7.0 TLS not available");
          return;
        }
        greeted = false;
        {
          reply("220 2.0.0 Ready to start TLS");
          return;
        }
      case "AUTH": {
        if (!greeted) {
          reply("503 5.5.1 EHLO first");
          return;
        }
        if (user) {
          reply("503 5.5.1 Already authenticated");
          return;
        }
        const [mechanism = "", initial] = args.split(" ");
        if (mechanism.toUpperCase() === "PLAIN") {
          if (initial === undefined) {
            plainPending = true;
            reply("334 ");
            return;
          }
          const decoded = decodePlain(initial);
          if (decoded) authenticate(decoded.username, decoded.password);
          else reply("501 5.5.2 Bad AUTH");
          return;
        }
        if (mechanism.toUpperCase() === "LOGIN") {
          login = { step: "user", username: "" };
          reply("334 VXNlcm5hbWU6");
          return;
        }
        reply("504 5.5.4 Unrecognized authentication type");
        return;
      }
      case "MAIL": {
        if (!user) {
          reply("530 5.7.0 Authentication required");
          return;
        }
        const from = ADDRESS.exec(args.replace(/^FROM:\s*/i, ""))?.[1]?.toLowerCase();
        if (from === undefined) {
          reply("501 5.1.7 Bad sender address syntax");
          return;
        }
        if (from !== user.address) {
          reply("553 5.7.1 Sender address rejected: not owned by user");
          return;
        }
        if (takeMailFailure(core, "smtp", "rate_limited")) {
          reply("450 4.7.1 Too many messages, slow down and try again later");
          return;
        }
        envelope = { from, to: [] };
        reply("250 2.1.0 OK");
        return;
      }
      case "RCPT": {
        if (!envelope) {
          reply("503 5.5.1 MAIL first");
          return;
        }
        const to = ADDRESS.exec(args.replace(/^TO:\s*/i, ""))?.[1]?.toLowerCase();
        if (!to) {
          reply("501 5.1.3 Bad recipient address syntax");
          return;
        }
        if (takeMailFailure(core, "smtp", "reject_recipient")) {
          reply("550 5.1.1 Recipient address rejected: user unknown");
          return;
        }
        envelope.to.push(to);
        reply("250 2.1.5 OK");
        return;
      }
      case "DATA":
        if (!envelope || envelope.to.length === 0) {
          reply("503 5.5.1 RCPT first");
          return;
        }
        data = [];
        {
          reply("354 End data with <CR><LF>.<CR><LF>");
          return;
        }
      case "RSET":
        envelope = null;
        {
          reply("250 2.0.0 OK");
          return;
        }
      case "NOOP": {
        reply("250 2.0.0 OK");
        return;
      }
      case "QUIT":
        reply("221 2.0.0 Bye");
        {
          wire.end();
          return;
        }
      default: {
        reply("502 5.5.2 Command not recognized");
        return;
      }
    }
  };

  const pump = async () => {
    for (let line = input.line(); line !== null; line = input.line()) {
      if (data !== null) {
        if (line !== ".") data.push(line);
        else {
          const lines = data;
          data = null;
          await finishData(lines);
        }
      } else if (plainPending) {
        plainPending = false;
        const decoded = decodePlain(line);
        if (decoded) authenticate(decoded.username, decoded.password);
        else reply("501 5.5.2 Bad AUTH");
      } else if (login) {
        const value = atob(line);
        if (login.step === "user") {
          login = { step: "password", username: value };
          reply("334 UGFzc3dvcmQ6");
        } else {
          const { username } = login;
          login = null;
          authenticate(username, value);
        }
      } else command(line);
    }
  };

  return {
    start() {
      if (takeMailFailure(core, "smtp", "unavailable")) {
        reply("421 4.3.2 Service not available, closing transmission channel");
        wire.end();
        return;
      }
      reply(`220 ${core.smtpHost} ESMTP fake`);
    },
    receive(bytes) {
      input.push(bytes);
      queue.run(pump);
    },
  };
}
