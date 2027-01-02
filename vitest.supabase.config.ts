import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const projectRoot = fileURLToPath(new URL("./", import.meta.url));

// Tier 2a configuration. Never selected by `npm test`; reachable only through
// the approved `test:supabase` script, whose pre-hook runs the Tier 1 scan.
export default defineConfig({
  envDir: false,
  resolve: {
    alias: [{ find: /^@\//, replacement: projectRoot }],
  },
  test: {
    environment: "node",
    include: ["tests/supabase/**/*.supabase.spec.ts"],
    // Reserved for Tier 2b, which needs its own Operation_Approval.
    exclude: ["tests/supabase/repositories.supabase.spec.ts", "**/node_modules/**"],
    globalSetup: ["./tests/supabase/support/global-setup.ts"],
    fileParallelism: false,
  },
});
