import { adapterFailure, type AdapterOutcome } from "./cli-output-adapter";

export const MAX_CONNECTION_URL_INPUT_BYTES = 4096;
const MAX_CONNECTION_URL_TRANSPORT_BYTES = MAX_CONNECTION_URL_INPUT_BYTES + 1;

export function readConnectionUrlInputBytesWith(
  isPipe: boolean,
  read: (target: Uint8Array, offset: number, length: number) => number,
): Uint8Array | undefined {
  if (!isPipe) return undefined;

  const input = new Uint8Array(MAX_CONNECTION_URL_TRANSPORT_BYTES + 1);
  let length = 0;
  try {
    while (length < input.length) {
      const count = read(input, length, input.length - length);
      if (!Number.isInteger(count) || count < 0 || count > input.length - length) {
        input.fill(0);
        return undefined;
      }
      if (count === 0) break;
      length += count;
    }
  } catch {
    input.fill(0);
    return undefined;
  }

  if (length > MAX_CONNECTION_URL_TRANSPORT_BYTES) {
    input.fill(0);
    return undefined;
  }
  return input.subarray(0, length);
}

export function decodeConnectionUrlInput(input: Uint8Array): string | undefined {
  if (
    input.byteLength < 2 ||
    input.byteLength > MAX_CONNECTION_URL_TRANSPORT_BYTES ||
    input[input.byteLength - 1] !== 0x0a
  ) {
    return undefined;
  }

  const urlBytes = input.subarray(0, input.byteLength - 1);
  if (urlBytes.byteLength === 0 || urlBytes.byteLength > MAX_CONNECTION_URL_INPUT_BYTES) {
    return undefined;
  }

  let value: string;
  try {
    value = new TextDecoder("utf-8", { fatal: true }).decode(urlBytes);
  } catch {
    return undefined;
  }

  return /^[\x21-\x7e]+$/.test(value) ? value : undefined;
}

export async function runConnectionUrlInputWith(
  input: Uint8Array,
  run: (connectionUrl: string) => Promise<AdapterOutcome>,
): Promise<AdapterOutcome> {
  let connectionUrl = decodeConnectionUrlInput(input);
  input.fill(0);
  if (connectionUrl === undefined) return adapterFailure("starter-input");

  try {
    return await run(connectionUrl);
  } catch {
    return adapterFailure("unexpected");
  } finally {
    connectionUrl = "";
  }
}
