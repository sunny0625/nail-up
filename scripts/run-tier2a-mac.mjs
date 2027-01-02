import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { APPROVED_PROJECT_ALLOWLIST } from "../tests/fixtures/approved-project-allowlist.ts";
import { readEnvironmentSnapshot } from "../tests/supabase/support/environment.ts";
import { runTier2aMac, Tier2aLoaderError } from "./tier2a-mac-loader.ts";

async function main() {
  try {
    const status = await runTier2aMac({
      args: process.argv.slice(2),
      platform: process.platform,
      nodeVersion: process.version,
      nodeExecutablePath: process.execPath,
      nodeOptions: process.env.NODE_OPTIONS,
      currentUserId: process.getuid?.(),
      parentEnvironment: process.env,
      approvedProjects: APPROVED_PROJECT_ALLOWLIST,
      readEnvironmentSnapshot,
    });
    console.log(`Tier 2a runner exited with status ${status}.`);
    process.exitCode = status;
  } catch (error) {
    const code = error instanceof Tier2aLoaderError ? error.code : "unexpected";
    console.error(`Tier 2a loader failed closed (${code}).`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  await main();
}
