// Node entrypoint for the local-only CLI-output adapter. Run by the USER as:
//     node tests/supabase/support/cli-output-adapter.entry.mjs < envelope.txt
// where the envelope is piped from the user's terminal capture of an already
// approved, already executed Supabase CLI command. This plain-JavaScript file
// exists because Node executes it directly: it wires the TypeScript extractor
// and adapter modules together with explicit .ts specifiers (Node's type
// stripping loads them), while TypeScript itself keeps extensionless imports.
//
// Reads standard input (file descriptor 0) as text, prints exactly one line —
// either the JSON extractor result or the fixed ADAPTER_RESULT failure line —
// and exits non-zero on any failure by throwing a fixed error. Never touches
// the environment, never spawns a process, never calls the Supabase CLI, and
// never echoes any part of the captured streams.

import { readSync } from "node:fs";
import { extractCliOutput } from "./cli-output-extractor.ts";
import { adapterMainWith, MAX_ENVELOPE_BYTES } from "./cli-output-adapter.ts";

let input = "";
let oversized = false;
try {
  const chunks = [];
  let total = 0;
  while (true) {
    const chunk = Buffer.alloc(Math.min(8192, MAX_ENVELOPE_BYTES + 1 - total));
    const bytesRead = readSync(0, chunk, 0, chunk.length, null);
    if (bytesRead === 0) break;
    total += bytesRead;
    if (total > MAX_ENVELOPE_BYTES) {
      oversized = true;
      break;
    }
    chunks.push(chunk.subarray(0, bytesRead));
  }
  if (!oversized) input = Buffer.concat(chunks, total).toString("utf8");
} catch {
  console.log("ADAPTER_RESULT fail:stdin-unreadable");
  throw new Error("adapter-failed");
}

if (oversized) {
  console.log("ADAPTER_RESULT fail:envelope-oversize");
  throw new Error("adapter-failed");
}

const outcome = adapterMainWith(extractCliOutput, input);
console.log(outcome.line);
if (outcome.exit !== 0) {
  // Fixed message only; the throw makes the exit status non-zero.
  throw new Error("adapter-failed");
}
