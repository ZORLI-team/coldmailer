// T-011: AES-256-GCM round trips and MASTER_KEY parsing (AC-F008-1, AC-F008-4).
import { AppError } from "@ce/core/errors";
import { describe, expect, it } from "vitest";
import {
  decodeText,
  encodeText,
  fromBase64,
  importAesKey,
  KEY_BYTES,
  open,
  randomBytes,
  seal,
  toBase64,
} from "./crypto.ts";
import { VAULT_ERRORS } from "./errors.ts";
import { randomMasterKey } from "./fixtures/vault.ts";
import { importMasterKey } from "./master-key.ts";

const aesKey = () => importAesKey(randomBytes(KEY_BYTES));

async function codeOf(promise: Promise<unknown>): Promise<string> {
  const error: unknown = await promise.then(
    () => null,
    (thrown: unknown) => thrown,
  );
  return error instanceof AppError ? error.code : "no AppError";
}

describe("AES-256-GCM", () => {
  it("AC-F008-1 seals and opens a value with AES-256-GCM, a fresh nonce each time", async () => {
    const key = await aesKey();
    const first = await seal(key, encodeText("value-to-keep-ünïcode"), "ctx");
    const second = await seal(key, encodeText("value-to-keep-ünïcode"), "ctx");
    expect(first.iv).not.toBe(second.iv);
    expect(first.ciphertext).not.toBe(second.ciphertext);
    expect(first.ciphertext).not.toContain("value-to-keep");
    const opened = await open(key, first, "ctx");
    expect(opened && decodeText(opened)).toBe("value-to-keep-ünïcode");
    expect(key.algorithm).toMatchObject({ name: "AES-GCM", length: 256 });
    expect(key.extractable).toBe(false);
  });

  it("AC-F008-1 refuses to open with another key, another context or altered bytes", async () => {
    const key = await aesKey();
    const sealed = await seal(key, encodeText("value"), "ws_a:name");
    expect(await open(await aesKey(), sealed, "ws_a:name")).toBeNull();
    expect(await open(key, sealed, "ws_b:name")).toBeNull();
    const bytes = fromBase64(sealed.ciphertext) ?? new Uint8Array();
    bytes[0] = (bytes[0] ?? 0) ^ 1;
    expect(await open(key, { ...sealed, ciphertext: toBase64(bytes) }, "ws_a:name")).toBeNull();
    expect(await open(key, { ...sealed, iv: "not base64!" }, "ws_a:name")).toBeNull();
    expect(
      await open(key, { ...sealed, iv: toBase64(randomBytes(KEY_BYTES)) }, "ws_a:name"),
    ).toBeNull();
  });

  it("AC-F008-1 round-trips base64 and rejects text that is not base64", () => {
    const bytes = randomBytes(KEY_BYTES);
    expect(fromBase64(toBase64(bytes))).toEqual(bytes);
    expect(fromBase64("abc")).toBeNull();
    expect(fromBase64("ab$=")).toBeNull();
    expect(decodeText(new Uint8Array([0xff, 0xfe]))).toBeNull();
  });
});

describe("MASTER_KEY", () => {
  it("AC-F008-1 imports MASTER_KEY as a non-extractable AES-256 key", async () => {
    const key = await importMasterKey(`  ${randomMasterKey()}\n`);
    expect(key.algorithm).toMatchObject({ name: "AES-GCM", length: 256 });
    expect(key.extractable).toBe(false);
  });

  it("AC-F008-4 refuses a missing or malformed MASTER_KEY with a clear error", async () => {
    expect(await codeOf(importMasterKey(undefined))).toBe(VAULT_ERRORS.masterKeyMissing.code);
    expect(await codeOf(importMasterKey("   "))).toBe(VAULT_ERRORS.masterKeyMissing.code);
    expect(await codeOf(importMasterKey("not base64 at all"))).toBe(
      VAULT_ERRORS.masterKeyInvalid.code,
    );
    const short = toBase64(randomBytes(KEY_BYTES / 2));
    expect(await codeOf(importMasterKey(short))).toBe(VAULT_ERRORS.masterKeyInvalid.code);
    const error = await importMasterKey("x").catch((thrown: unknown) => thrown);
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).status).toBe(503);
    expect((error as AppError).message).toMatch(/openssl rand -base64 32/);
  });
});
