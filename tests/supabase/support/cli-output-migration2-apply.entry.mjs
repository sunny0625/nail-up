import "./cli-output-starter-register.mjs";
import { fstatSync, readSync } from "node:fs";

async function main() {
  let outcome;
  try {
    const [
      { runNailUpDevMigration2Apply, normalizeNailUpDevMigration2ApplyOutcome },
      { readConnectionUrlInputBytesWith, runConnectionUrlInputWith },
      { adapterFailure },
    ] = await Promise.all([
      import("./cli-output-starter.ts"),
      import("./cli-output-stdin.ts"),
      import("./cli-output-adapter.ts"),
    ]);
    const input = readConnectionUrlInputBytesWith(fstatSync(0).isFIFO(), (target, offset, length) =>
      readSync(0, target, offset, length, null),
    );
    const candidate = input === undefined
      ? adapterFailure("starter-input")
      : await runConnectionUrlInputWith(input, runNailUpDevMigration2Apply);
    outcome = normalizeNailUpDevMigration2ApplyOutcome(candidate);
  } catch {
    outcome = { ok: false, line: "ADAPTER_RESULT fail:starter-runtime", exit: 1 };
  }
  console.log(outcome.line);
}

await main();
