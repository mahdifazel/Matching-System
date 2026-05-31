import { defineConfig } from "vitest/config";

import { sharedVitestConfig } from "../../vitest.shared.ts";

export default defineConfig(
  sharedVitestConfig({
    environment: "jsdom",
    setupFiles: ["./src/test-setup.ts"],
    thresholds: { lines: 80, branches: 80, functions: 80, statements: 80 },
  }),
);
