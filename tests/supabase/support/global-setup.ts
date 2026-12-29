import { APPROVED_PROJECT_ALLOWLIST } from "../../fixtures/approved-project-allowlist";
import { assertTier1ScanPasses } from "../../support/tier1-scan";
import { readEnvironmentSnapshot } from "./environment";
import { runPreConnectionGuards } from "./guards";

// Runs the Tier 1 scan gate and environment guards before any test file loads.
export default function globalSetup(): void {
  runPreConnectionGuards({
    runScan: () => assertTier1ScanPasses(),
    snapshot: readEnvironmentSnapshot(),
    allowlist: APPROVED_PROJECT_ALLOWLIST,
  });
}
