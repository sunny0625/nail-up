import eslintComments from "@eslint-community/eslint-plugin-eslint-comments";
import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Requirement 13.14 (Feature Spec 03, task 8): every directive that can turn
  // a rule off (`eslint`, `eslint-disable`, `eslint-disable-line`,
  // `eslint-disable-next-line`) must carry a `-- description`. Because
  // `@typescript-eslint/no-explicit-any` is an error, any `any` therefore needs
  // a justifying comment. Only the directive kinds that cannot disable a rule
  // are exempt.
  {
    plugins: { "@eslint-community/eslint-comments": eslintComments },
    rules: {
      "@eslint-community/eslint-comments/require-description": [
        "error",
        { ignore: ["eslint-enable", "eslint-env", "exported", "global", "globals"] },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
