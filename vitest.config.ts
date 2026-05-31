import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: ["packages/contracts", "packages/domain", "packages/ui", "apps/api", "apps/web"],
  },
});
