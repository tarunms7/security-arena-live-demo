import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.spec.ts"],
    exclude: ["lab/**", "artifacts/**", "node_modules/**"],
  },
});
