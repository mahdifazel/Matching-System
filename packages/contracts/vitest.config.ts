import { defineConfig } from "vitest/config";

import { sharedVitestConfig } from "../../vitest.shared.ts";

export default defineConfig(
  sharedVitestConfig({
    environment: "node",
    thresholds: { lines: 85, branches: 85, functions: 85, statements: 85 },
  }),
);
