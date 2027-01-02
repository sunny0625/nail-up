// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { adapterFailure } from "./supabase/support/cli-output-adapter";
import {
  decodeConnectionUrlInput,
  MAX_CONNECTION_URL_INPUT_BYTES,
  readConnectionUrlInputBytesWith,
  runConnectionUrlInputWith,
} from "./supabase/support/cli-output-stdin";

const SYNTHETIC_URL = [
  "postgresql",
  "://",
  "synthetic%40user",
  ":",
  "synthetic%3Apass%2Fword",
  "@host.invalid:5432/postgres",
].join("");
const SYNTHETIC_CANARY = "synthetic-secret-canary";

describe("local stdin connection handoff", () => {
  it("accepts printable ASCII input without changing the value", () => {
    expect(decodeConnectionUrlInput(Buffer.from(`${SYNTHETIC_URL}\n`, "utf8"))).toBe(SYNTHETIC_URL);
  });

  it.each([
    ["empty input", Buffer.alloc(0)],
    ["missing line terminator", Buffer.from(SYNTHETIC_URL, "utf8")],
    ["oversized input", Buffer.from(`${"a".repeat(MAX_CONNECTION_URL_INPUT_BYTES + 1)}\n`)],
    ["invalid UTF-8", Buffer.from([0xff, 0xfe])],
    ["multiple lines", Buffer.from(`${SYNTHETIC_URL}\nextra\n`, "utf8")],
    ["extra line terminator", Buffer.from(`${SYNTHETIC_URL}\n\n`, "utf8")],
    ["carriage return", Buffer.from(`${SYNTHETIC_URL}\r\n`, "utf8")],
    ["embedded whitespace", Buffer.from("synthetic url", "utf8")],
    ["non-ASCII input", Buffer.from("synthetic-é", "utf8")],
  ])("rejects %s", (_label, input) => {
    expect(decodeConnectionUrlInput(input)).toBeUndefined();
  });

  it("accepts only pipe input and enforces the byte cap", () => {
    const input = Buffer.from(`${SYNTHETIC_URL}\n`);
    let cursor = 0;
    const read = (target: Uint8Array, offset: number, length: number): number => {
      const count = Math.min(input.length - cursor, length);
      target.set(input.subarray(cursor, cursor + count), offset);
      cursor += count;
      return count;
    };
    const readPipe = vi.fn(read);

    expect(readConnectionUrlInputBytesWith(false, readPipe)).toBeUndefined();
    expect(readPipe).not.toHaveBeenCalled();
    const bytes = readConnectionUrlInputBytesWith(true, readPipe);
    expect(bytes && decodeConnectionUrlInput(bytes)).toBe(SYNTHETIC_URL);

    const oversizedRead = (target: Uint8Array, offset: number): number => {
      target.fill(0x61, offset);
      return target.length - offset;
    };
    expect(readConnectionUrlInputBytesWith(true, oversizedRead)).toBeUndefined();
    for (const invalidCount of [Number.NaN, -1, 0.5, Number.MAX_SAFE_INTEGER]) {
      expect(readConnectionUrlInputBytesWith(true, () => invalidCount)).toBeUndefined();
    }
    expect(readConnectionUrlInputBytesWith(true, () => {
      throw new Error(SYNTHETIC_CANARY);
    })).toBeUndefined();
  });

  it("passes percent-encoded credentials unchanged after removing the single transport newline", async () => {
    const run = vi.fn(async (connectionUrl: string) => {
      expect(connectionUrl === SYNTHETIC_URL).toBe(true);
      return adapterFailure("starter-target");
    });
    const input = Buffer.from(`${SYNTHETIC_URL}\n`);
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const outcome = await runConnectionUrlInputWith(input, run);
      expect(outcome).toEqual(adapterFailure("starter-target"));
      expect(run).toHaveBeenCalledTimes(1);
      expect(input.every((byte) => byte === 0)).toBe(true);
      expect(log).not.toHaveBeenCalled();
      expect(error).not.toHaveBeenCalled();
    } finally {
      log.mockRestore();
      error.mockRestore();
    }
  });

  it.each([
    ["empty input", Buffer.alloc(0)],
    ["missing transport newline", Buffer.from(SYNTHETIC_URL, "utf8")],
    ["extra newline", Buffer.from(`${SYNTHETIC_URL}\n\n`, "utf8")],
    ["carriage return", Buffer.from(`${SYNTHETIC_URL}\r\n`, "utf8")],
    ["embedded whitespace", Buffer.from(`${SYNTHETIC_URL} `, "utf8")],
    ["invalid UTF-8", Buffer.from([0xff, 0xfe, 0x0a])],
  ])("returns a fixed input failure for %s without calling the starter", async (_label, input) => {
    const run = vi.fn(async () => {
      throw new Error(SYNTHETIC_CANARY);
    });

    const invalid = await runConnectionUrlInputWith(input, run);
    expect(invalid).toEqual(adapterFailure("starter-input"));
    expect(run).not.toHaveBeenCalled();
    expect(invalid.line).not.toContain(SYNTHETIC_CANARY);
    expect(invalid.line).not.toContain(SYNTHETIC_URL);
  });

  it("withholds injected starter errors without leaking their content", async () => {
    const run = vi.fn(async () => {
      throw new Error(SYNTHETIC_CANARY);
    });
    const failed = await runConnectionUrlInputWith(Buffer.from(`${SYNTHETIC_URL}\n`), run);
    expect(failed).toEqual(adapterFailure("unexpected"));
    expect(failed.line).not.toContain(SYNTHETIC_CANARY);
    expect(failed.line).not.toContain(SYNTHETIC_URL);
  });
});
