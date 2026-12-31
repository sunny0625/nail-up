import {
  adapterFailure,
  adapterMainWith,
  MAX_ENVELOPE_BYTES,
  type AdapterOutcome,
  type ExtractCliOutput,
} from "./cli-output-adapter";

export const MAX_CAPTURE_STREAM_BYTES = 65_536;

export interface CaptureReadable {
  on(event: "data", listener: (chunk: Uint8Array) => void): unknown;
  on(event: "error", listener: (error: Error) => void): unknown;
}

export interface CaptureChild {
  readonly stdout: CaptureReadable;
  readonly stderr: CaptureReadable;
  on(event: "error", listener: (error: Error) => void): unknown;
  on(event: "close", listener: (code: number | null, signal: string | null) => void): unknown;
  kill(signal: "SIGKILL"): boolean;
}

/** Must provide piped stdout/stderr and must not echo or persist either stream. */
export type StartCaptureChild = () => CaptureChild;

/**
 * Captures a caller-started child through an injected interface, retaining
 * bounded stream bytes only in memory and delegating all output decisions to
 * the existing adapter and extractor.
 */
export function captureChildOutputWith(
  startChild: StartCaptureChild,
  extract: ExtractCliOutput,
): Promise<AdapterOutcome> {
  let child: CaptureChild;
  try {
    child = startChild();
  } catch {
    return Promise.resolve(adapterFailure("capture-launch"));
  }

  if (
    child === null ||
    typeof child !== "object" ||
    typeof child.on !== "function" ||
    typeof child.kill !== "function" ||
    child.stdout === null ||
    typeof child.stdout !== "object" ||
    typeof child.stdout.on !== "function" ||
    child.stderr === null ||
    typeof child.stderr !== "object" ||
    typeof child.stderr.on !== "function"
  ) {
    return Promise.resolve(adapterFailure("capture-unexpected"));
  }

  return new Promise((resolve) => {
    const stdout = Buffer.alloc(MAX_CAPTURE_STREAM_BYTES);
    const stderr = Buffer.alloc(MAX_CAPTURE_STREAM_BYTES);
    let stdoutLength = 0;
    let stderrLength = 0;
    let settled = false;

    const finishFailure = (code: Parameters<typeof adapterFailure>[0], terminate: boolean): void => {
      if (settled) return;
      settled = true;
      stdout.fill(0);
      stderr.fill(0);
      if (terminate) {
        try {
          child.kill("SIGKILL");
        } catch {
          // The fixed failure outcome is retained if termination itself errors.
        }
      }
      resolve(adapterFailure(code));
    };

    const onData = (target: Buffer, currentLength: () => number, setLength: (length: number) => void) =>
      (chunk: Uint8Array): void => {
        if (settled) return;
        if (!(chunk instanceof Uint8Array)) {
          finishFailure("capture-stream", true);
          return;
        }
        const length = currentLength();
        if (chunk.byteLength > MAX_CAPTURE_STREAM_BYTES - length) {
          finishFailure("capture-output-oversize", true);
          return;
        }
        target.set(chunk, length);
        setLength(length + chunk.byteLength);
      };

    try {
      child.stdout.on("data", onData(stdout, () => stdoutLength, (length) => { stdoutLength = length; }));
      child.stderr.on("data", onData(stderr, () => stderrLength, (length) => { stderrLength = length; }));
      child.stdout.on("error", () => finishFailure("capture-stream", true));
      child.stderr.on("error", () => finishFailure("capture-stream", true));
      child.on("error", () => finishFailure("capture-process", true));
      child.on("close", (code, signal) => {
        if (settled) return;
        if (signal !== null || code === null || !Number.isInteger(code) || code < 0 || code > 255) {
          finishFailure("capture-abnormal-exit", false);
          return;
        }

        let envelope = "";
        try {
          envelope =
            `EXIT ${code}\n` +
            `STDOUT ${stdout.subarray(0, stdoutLength).toString("base64")}\n` +
            `STDERR ${stderr.subarray(0, stderrLength).toString("base64")}\n`;
          if (Buffer.byteLength(envelope, "utf8") > MAX_ENVELOPE_BYTES) {
            finishFailure("envelope-oversize", false);
            return;
          }
          const outcome = adapterMainWith(extract, envelope);
          settled = true;
          stdout.fill(0);
          stderr.fill(0);
          envelope = "";
          resolve(outcome);
        } catch {
          finishFailure("capture-unexpected", false);
        }
      });
    } catch {
      finishFailure("capture-unexpected", true);
    }
  });
}
