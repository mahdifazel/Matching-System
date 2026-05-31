import type { ViteUserConfig } from "vitest/config";

interface CoverageThresholds {
  lines: number;
  branches: number;
  functions: number;
  statements: number;
}

interface SharedOptions {
  environment: "node" | "jsdom";
  thresholds: CoverageThresholds;
  setupFiles?: string[];
}

export function sharedVitestConfig(opts: SharedOptions): ViteUserConfig {
  return {
    test: {
      environment: opts.environment,
      globals: false,
      include: ["src/**/*.test.{ts,tsx}", "test/**/*.test.{ts,tsx}"],
      ...(opts.setupFiles ? { setupFiles: opts.setupFiles } : {}),
      coverage: {
        provider: "v8",
        reporter: ["text", "lcov", "html"],
        reportsDirectory: "./coverage",
        include: ["src/**/*.{ts,tsx}"],
        exclude: [
          "src/**/*.test.{ts,tsx}",
          "src/**/test-setup.ts",
          "src/**/*.d.ts",
          "**/dist/**",
          "**/node_modules/**",
        ],
        thresholds: opts.thresholds,
      },
    },
  };
}
