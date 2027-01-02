import "./cli-output-starter-register.mjs";
import { fstatSync, readSync } from "node:fs";

const FAILURE_LINE = "ADAPTER_RESULT fail:starter-runtime";

async function main() {
  let outcome;
  try {
    const [
      { runNailUpDevMigrationHistory, normalizeNailUpDevMigrationHistoryOutcome },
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
    const candidate =
      input === undefined
        ? adapterFailure("starter-input")
        : await runConnectionUrlInputWith(input, runNailUpDevMigrationHistory);
    outcome = normalizeNailUpDevMigrationHistoryOutcome(candidate);
  } catch {
    outcome = { line: FAILURE_LINE, exit: 1 };
  }

  console.log(outcome.line);
}

await main();
