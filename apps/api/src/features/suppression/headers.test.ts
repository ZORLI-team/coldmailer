// T-029: the unsubscribe headers every cold email carries (AC-F023-1) and
// the signed tokens of their `/u/{token}` links: they name the recipient by
// hash only, verify only under this MASTER_KEY, and any change to them is
// refused. No mail is sent.
import { newId } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import { randomMasterKey } from "../../platform/vault/fixtures/vault.ts";
import { addressHashOf, normalizeAddress } from "./address.ts";
import {
  isMailtoUnsubscribe,
  mailtoUnsubscribeOf,
  unsubscribeHeaders,
  unsubscribeMailto,
} from "./headers.ts";
import { createUnsubscribeToken, readUnsubscribeToken } from "./token.ts";

const masterKey = randomMasterKey();
const BASE = "https://api.example.com";

function headersFor(recipient: string, messageId = newId("msg")) {
  return unsubscribeHeaders({
    masterKey,
    baseUrl: BASE,
    workspaceId: newId("ws"),
    recipient,
    mailbox: "sam@trybrightside.example",
    messageId,
  });
}

function linkOf(header: string): string {
  const match = /^<(https:[^>]+)>, <(mailto:[^>]+)>$/.exec(header);
  if (match?.[1] === undefined) throw new Error(`not a List-Unsubscribe value: ${header}`);
  return match[1];
}

describe("unsubscribe headers", () => {
  it("AC-F023-1 every cold email carries List-Unsubscribe (https and mailto) and List-Unsubscribe-Post", async () => {
    const headers = await headersFor("Priya.Raman@Northwind.example");
    expect(headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    const value = headers["List-Unsubscribe"];
    expect(value).toMatch(
      /^<https:\/\/api\.example\.com\/u\/[^>]+>, <mailto:sam@trybrightside\.example\?subject=unsubscribe%20msg_[0-9A-Z]{26}>$/,
    );
    // The link names the recipient by hash only, never by address.
    expect(value.toLowerCase()).not.toContain("priya");
    expect(value).not.toContain("northwind");
  });

  it("AC-F023-1 the link's token verifies and names the workspace, the address hash and the message", async () => {
    const workspaceId = newId("ws");
    const messageId = newId("msg");
    const headers = await unsubscribeHeaders({
      masterKey,
      baseUrl: BASE,
      workspaceId,
      recipient: " priya@northwind.example ",
      mailbox: "sam@trybrightside.example",
      messageId,
    });
    const token = new URL(linkOf(headers["List-Unsubscribe"])).pathname.split("/").pop() ?? "";
    expect(await readUnsubscribeToken(masterKey, token)).toEqual({
      workspaceId,
      addressHash: await addressHashOf("PRIYA@northwind.example"),
      messageId,
    });
  });

  it("T-029 a token changed in any way, or signed under another MASTER_KEY, is refused", async () => {
    const input = {
      workspaceId: newId("ws"),
      addressHash: await addressHashOf("priya@northwind.example"),
      messageId: null,
    };
    const token = await createUnsubscribeToken(masterKey, input);
    expect(await readUnsubscribeToken(masterKey, token)).toEqual(input);
    const other = await createUnsubscribeToken(masterKey, {
      ...input,
      addressHash: await addressHashOf("someone.else@northwind.example"),
    });
    const [version, workspace, , message, signature] = token.split(".");
    const forged = [version, workspace, other.split(".")[2], message, signature].join(".");
    // The signature's last character carries two unused bits: only our spelling is accepted.
    const last = token.at(-1) ?? "";
    const respelled = `${token.slice(0, -1)}${String.fromCharCode(last.charCodeAt(0) ^ 1)}`;
    for (const bad of [
      forged,
      respelled,
      `${token}x`,
      token.slice(0, -2),
      token.replace(/^1\./, "2."),
      token.split(".").slice(0, 4).join("."),
      "",
      "not-a-token",
      "x".repeat(1000),
    ])
      expect(await readUnsubscribeToken(masterKey, bad)).toBeNull();
    expect(await readUnsubscribeToken(randomMasterKey(), token)).toBeNull();
  });

  it("T-029 signing needs MASTER_KEY: missing or malformed is refused by code", async () => {
    const input = {
      workspaceId: newId("ws"),
      addressHash: await addressHashOf("priya@northwind.example"),
      messageId: null,
    };
    await expect(createUnsubscribeToken(undefined, input)).rejects.toMatchObject({
      code: "vault.master_key_missing",
    });
    await expect(createUnsubscribeToken("short", input)).rejects.toMatchObject({
      code: "vault.master_key_invalid",
    });
  });

  it("T-029 addresses are compared trimmed and lower case; the mailto reply is recognised", async () => {
    expect(normalizeAddress("  Priya@Northwind.Example ")).toBe("priya@northwind.example");
    expect(await addressHashOf("Priya@Northwind.Example")).toBe(
      await addressHashOf("priya@northwind.example"),
    );
    expect(await addressHashOf("priya@northwind.example")).toMatch(/^[0-9a-f]{64}$/);
    for (const subject of ["unsubscribe", "Unsubscribe", "Re: unsubscribe", "RE: Re: UNSUBSCRIBE"])
      expect(isMailtoUnsubscribe(subject)).toBe(true);
    for (const subject of ["Re: your note", "please unsubscribe me", ""])
      expect(isMailtoUnsubscribe(subject)).toBe(false);
  });

  it("CR-166 the mailto subject names the message it answers; mail sent before that still counts", () => {
    const id = newId("msg");
    for (const subject of [
      `unsubscribe ${id}`,
      `Re: Unsubscribe ${id.toLowerCase()}`,
      `unsubscribe+${id}`,
    ]) {
      expect(isMailtoUnsubscribe(subject)).toBe(true);
      expect(mailtoUnsubscribeOf(subject)).toBe(id);
    }
    expect(mailtoUnsubscribeOf("unsubscribe")).toBeNull();
    for (const subject of [
      id,
      `unsubscribe me ${id}`,
      `unsubscribe ${id}0`,
      "unsubscribe msg_1",
    ])
      expect(isMailtoUnsubscribe(subject)).toBe(false);
    expect(unsubscribeMailto("sam@trybrightside.example", null)).toBe(
      "mailto:sam@trybrightside.example?subject=unsubscribe",
    );
  });
});
